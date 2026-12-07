package com.serpsquad.agent;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.stream.Stream;

/**
 * Keeping the agent's own files in the agency's Google Drive.
 *
 * The company decides, per kind of file, where it is kept: on this computer,
 * in Google Drive, or both. Two kinds are made here: the research notes
 * ("notes": the project's working folder) and the working documents
 * ("documents": Excel sheets and Word files for the team).
 *
 * This computer never talks to Google and never holds the Google sign-in:
 * it hands a file to the CRM, and the CRM stores it in the connected Drive.
 *
 *   both   a file is saved here and a copy is sent to Drive after every save.
 *   drive  Drive is the home. A file is fetched when the agent asks for it,
 *          sent back after every save, and the copy on this computer is
 *          removed when the task ends, once Drive is known to have it.
 *   local  nothing is sent.
 *
 * A small list beside the files (drive-sync.json) remembers what Drive
 * already has, by size and time of each file, so only what is new or changed
 * is sent, files made before Drive was switched on are sent the first time
 * the project is worked on, and a file that could not be sent is never
 * removed from this computer.
 */
final class DriveStore {
    static final long FILE_MAX = 8L * 1024 * 1024;        // the most the CRM passes on to Drive for one file
    private static final int SEND_AT_ONCE = 60;           // files sent in one go when a project catches up
    private static final java.util.Set<String> KINDS = java.util.Set.of("md", "txt", "csv", "tsv", "json", "html", "htm", "xml", "yaml", "yml", "xlsx", "docx");

    private final CrmClient crm;
    private final String taskId, projectId;
    private final Path root;                              // <home>/work/<project>
    private final String notes, documents;
    private ObjectNode sent = null;                       // "notes/<path>" -> { size, mtime }
    private String lastProblem = "";

    DriveStore(CrmClient crm, String taskId, String projectId, Path root, JsonNode modes) {
        this.crm = crm;
        this.taskId = taskId == null ? "" : taskId;
        this.projectId = projectId == null ? "" : projectId;
        this.root = root;
        this.notes = mode(modes.path("notes").asText("local"));
        this.documents = mode(modes.path("documents").asText("local"));
    }

    private static String mode(String m) { return "drive".equals(m) || "both".equals(m) ? m : "local"; }

    String modeOf(String cat) { return crm == null ? "local" : "notes".equals(cat) ? notes : documents; }

    /** Is this kind of file kept in Drive at all (alone or beside the copy here)? */
    boolean on(String cat) { return !"local".equals(modeOf(cat)); }

    /** Is Drive the only home of this kind of file? */
    boolean driveOnly(String cat) { return "drive".equals(modeOf(cat)); }

    String lastProblem() { return lastProblem; }

    private Path listFile() { return root.resolve("drive-sync.json"); }

    private ObjectNode sent() {
        if (sent != null) return sent;
        try {
            JsonNode j = Files.isRegularFile(listFile()) ? Json.parse(Files.readString(listFile(), StandardCharsets.UTF_8)) : null;
            sent = j != null && j.isObject() ? (ObjectNode) j : Json.obj();
        } catch (Exception e) {
            sent = Json.obj();          // unreadable: everything is sent once more, which is harmless
        }
        return sent;
    }

    private void saveSent() {
        try {
            Files.createDirectories(root);
            Path tmp = listFile().resolveSibling("drive-sync.json.tmp");
            Files.writeString(tmp, Json.str(sent()), StandardCharsets.UTF_8);
            Files.move(tmp, listFile(), StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException ignored) { /* the file is then sent again next time */ }
    }

    private ObjectNode ask(String action, String cat) {
        ObjectNode b = Json.obj();
        if (!taskId.isEmpty()) b.put("taskId", taskId); else b.put("projectId", projectId);
        b.put("action", action).put("category", cat);
        return b;
    }

    private static String rel(Path base, Path file) { return base.toAbsolutePath().normalize().relativize(file.toAbsolutePath().normalize()).toString().replace('\\', '/'); }

    private boolean unchanged(String key, Path file) throws IOException {
        JsonNode was = sent().path(key);
        return was.isObject() && was.path("size").asLong(-1) == Files.size(file) && was.path("mtime").asLong(-1) == Files.getLastModifiedTime(file).toMillis();
    }

    /**
     * Send one file to Drive after it was saved here. Returns what to tell the
     * agent about it ("" when this kind of file is not kept in Drive).
     */
    String put(String cat, Path base, Path file) {
        if (!on(cat)) return "";
        String path = rel(base, file), key = cat + "/" + path;
        try {
            long size = Files.size(file);
            if (size > FILE_MAX) { lastProblem = path + " is larger than 8 MB, so it stays on this computer only."; return " It is larger than 8 MB, so it is kept on this computer only, not in Google Drive."; }
            ObjectNode b = ask("put", cat);
            b.put("path", path).put("base64", Base64.getEncoder().encodeToString(Files.readAllBytes(file)));
            crm.post("agent/store", b);
            sent().putObject(key).put("size", size).put("mtime", Files.getLastModifiedTime(file).toMillis());
            saveSent();
            return driveOnly(cat) ? " It is kept in the agency's Google Drive." : " A copy is kept in the agency's Google Drive.";
        } catch (CrmClient.CrmException e) {
            if (e.status == 409 && String.valueOf(e.getMessage()).contains("kept on the agent's computer")) return "";      // switched back to the computer while this task ran
            lastProblem = Json.clip(String.valueOf(e.getMessage()), 200);
            return " It could not be stored in Google Drive just now (" + Json.clip(String.valueOf(e.getMessage()), 160) + "), so it is kept on this computer and sent at the next chance. Say so in your report.";
        } catch (IOException e) {
            return "";
        }
    }

    /** Make sure a file the agent named is on this computer: fetched from Drive when Drive is its home and it is not here. */
    void fetch(String cat, Path base, Path file) throws IOException {
        if (!driveOnly(cat) || Files.exists(file)) return;
        String path = rel(base, file);
        try {
            ObjectNode b = ask("get", cat);
            b.put("path", path);
            JsonNode r = crm.post("agent/store", b);
            byte[] bytes = Base64.getDecoder().decode(r.path("base64").asText(""));
            Files.createDirectories(file.getParent());
            Path tmp = file.resolveSibling(file.getFileName() + ".part");
            Files.write(tmp, bytes);
            Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
            sent().putObject(cat + "/" + path).put("size", Files.size(file)).put("mtime", Files.getLastModifiedTime(file).toMillis());
            saveSent();
        } catch (CrmClient.CrmException e) {
            if (e.status == 404 || e.status == 400) return;      // not in Drive either, or not a name a file can have there: the caller says "there is no such file"
            throw new IOException("The file is kept in Google Drive and could not be fetched just now: " + Json.clip(String.valueOf(e.getMessage()), 180));
        }
    }

    /** What Drive holds for this kind of file: "path<TAB>size<TAB>day" lines, or null when it could not be asked. */
    List<String[]> list(String cat) {
        if (!driveOnly(cat)) return null;
        try {
            List<String[]> out = new ArrayList<>();
            for (JsonNode e : crm.post("agent/store", ask("list", cat)).path("entries")) out.add(new String[] { e.path("path").asText(""), String.valueOf(e.path("size").asLong(0)), e.path("modified").asText("") });
            return out;
        } catch (CrmClient.CrmException e) {
            lastProblem = Json.clip(String.valueOf(e.getMessage()), 200);
            return null;
        }
    }

    /**
     * Send what is on this computer and not yet in Drive (files made before
     * Drive was switched on, files that could not be sent earlier, files
     * changed by hand). Returns how many files were sent.
     */
    int catchUp(String cat, Path base) {
        if (!on(cat) || base == null || !Files.isDirectory(base)) return 0;
        List<Path> due = new ArrayList<>();
        try (Stream<Path> w = Files.walk(base, 7)) {
            for (Path f : (Iterable<Path>) w::iterator) {
                if (due.size() >= SEND_AT_ONCE) break;
                String name = f.getFileName() == null ? "" : f.getFileName().toString();
                if (!Files.isRegularFile(f) || name.startsWith(".") || name.startsWith("~$") || name.endsWith(".tmp") || name.endsWith(".part")) continue;
                int dot = name.lastIndexOf('.');
                if (dot < 0 || !KINDS.contains(name.substring(dot + 1).toLowerCase())) continue;      // only the kinds of file the agent itself makes
                if (Files.size(f) > FILE_MAX || unchanged(cat + "/" + rel(base, f), f)) continue;
                due.add(f);
            }
        } catch (IOException e) {
            return 0;
        }
        int n = 0;
        for (Path f : due) {
            String before = lastProblem;
            lastProblem = "";
            put(cat, base, f);
            if (lastProblem.isEmpty()) { n++; lastProblem = before; } else break;      // Drive is not taking files right now: the rest waits
        }
        return n;
    }

    /**
     * When a task ends: where Drive is the only home, the copies on this
     * computer go, but only those Drive is known to hold exactly as they are
     * here. Anything not sent, or changed since, stays.
     */
    void tidy(String cat, Path base) {
        if (!driveOnly(cat) || base == null || !Files.isDirectory(base)) return;
        catchUp(cat, base);
        try (Stream<Path> w = Files.walk(base, 7)) {
            List<Path> all = new ArrayList<>();
            w.forEach(all::add);
            for (Path f : all) {
                if (!Files.isRegularFile(f)) continue;
                if (unchanged(cat + "/" + rel(base, f), f)) Files.deleteIfExists(f);
            }
            /* folders left empty go too, deepest first; the top folder stays */
            all.sort((a, b) -> b.getNameCount() - a.getNameCount());
            for (Path d : all) if (Files.isDirectory(d) && !d.equals(base)) { try (Stream<Path> in = Files.list(d)) { if (in.findAny().isEmpty()) Files.deleteIfExists(d); } }
        } catch (IOException ignored) { /* what could not be removed is removed after the next task */ }
    }
}
