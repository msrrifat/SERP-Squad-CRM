package com.serpsquad.agent;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.SecureRandom;

/**
 * Chrome IDs: the named, separate Chrome profiles on this computer that a
 * person signed in to once (one per Google account or social login). A
 * project's channels in the CRM name the Chrome ID to use, so each client's
 * work happens in the right signed-in session and nowhere else. The agent
 * never signs in itself.
 */
final class Profiles {
    private static final String ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private final Config cfg;
    private ArrayNode list = Json.arr();

    Profiles(Config cfg) {
        this.cfg = cfg;
        load();
    }

    private Path file() { return cfg.dataDir().resolve("browser-profiles.json"); }

    private synchronized void load() {
        try {
            JsonNode n = Json.parse(Files.readString(file(), StandardCharsets.UTF_8));
            if (n.isArray()) list = (ArrayNode) n;
        } catch (Exception ignored) { /* none yet */ }
        /* the single Google profile of earlier versions becomes the first Chrome ID */
        if (list.isEmpty() && Files.isDirectory(cfg.dataDir().resolve("chrome-google"))) {
            ObjectNode p = list.addObject();
            p.put("id", newId()).put("name", "Google account").put("dir", "chrome-google").put("createdAt", System.currentTimeMillis());
            save();
        }
    }

    private void save() {
        try {
            Files.createDirectories(cfg.dataDir());
            Files.writeString(file(), Json.str(list), StandardCharsets.UTF_8);
        } catch (Exception e) {
            Log.warn("The list of Chrome IDs could not be saved: " + e.getMessage());
        }
    }

    private String newId() {
        SecureRandom r = new SecureRandom();
        while (true) {
            StringBuilder s = new StringBuilder("CH-");
            for (int i = 0; i < 4; i++) s.append(ALPHABET.charAt(r.nextInt(ALPHABET.length())));
            if (find(s.toString()) == null) return s.toString();
        }
    }

    private ObjectNode find(String id) {
        for (JsonNode p : list) if (p.path("id").asText().equals(id)) return (ObjectNode) p;
        return null;
    }

    /** For the CRM and the application: id, name and whether the profile folder exists yet. */
    synchronized ArrayNode view() {
        ArrayNode out = Json.arr();
        for (JsonNode p : list) {
            Path dir = dir(p.path("id").asText());
            out.addObject().put("id", p.path("id").asText()).put("name", p.path("name").asText()).put("createdAt", p.path("createdAt").asLong()).put("opened", dir != null && Files.isDirectory(dir));
        }
        return out;
    }

    synchronized int size() { return list.size(); }

    // ---------- is somebody signed in? ----------

    /* being looked at right now: not written to disk, a restart forgets it */
    private final java.util.Set<String> checking = java.util.concurrent.ConcurrentHashMap.newKeySet();

    void checking(String id, boolean on) { if (on) checking.add(id); else checking.remove(id); }

    /**
     * True while a Chrome window is open with this profile folder. Chrome keeps
     * a lock in it: on Windows a file that goes when Chrome goes; elsewhere a
     * link that names the process, and that can outlive a Chrome that was
     * killed, so there the process is looked up too.
     */
    static boolean inUse(Path dir) {
        if (dir == null) return false;
        if (Files.exists(dir.resolve("lockfile"), java.nio.file.LinkOption.NOFOLLOW_LINKS)) return true;
        Path lock = dir.resolve("SingletonLock");
        if (!Files.exists(lock, java.nio.file.LinkOption.NOFOLLOW_LINKS)) return false;
        try {
            String owner = Files.readSymbolicLink(lock).toString();          // "computer-name-12345"
            long pid = Long.parseLong(owner.substring(owner.lastIndexOf('-') + 1));
            return ProcessHandle.of(pid).map(ProcessHandle::isAlive).orElse(false);
        } catch (Exception e) {
            return true;        // not a link we can read: take Chrome's word for it
        }
    }

    /** What the look at Google found for this Chrome ID: "ok" (an account is signed in), "signin" (nobody is) or "error". */
    synchronized void googleResult(String id, String state, String account, String detail) {
        ObjectNode p = find(id);
        if (p == null) return;
        ObjectNode g = p.putObject("google");
        g.put("state", state).put("at", System.currentTimeMillis());
        if (account != null && !account.isBlank()) g.put("account", Json.clip(account, 120));
        if (detail != null && !detail.isBlank()) g.put("detail", Json.clip(detail, 200));
        save();
    }

    /** What a channel's sign-in check found for one site in this Chrome ID. */
    synchronized void siteResult(String id, String url, String state) {
        ObjectNode p = find(id);
        if (p == null || !("ok".equals(state) || "signin".equals(state))) return;
        String host;
        try { host = java.net.URI.create(url).getHost(); } catch (Exception e) { host = null; }
        if (host == null || host.isBlank()) return;
        host = host.toLowerCase().replaceFirst("^www\\.", "");
        ObjectNode sites = p.path("sites").isObject() ? (ObjectNode) p.get("sites") : p.putObject("sites");
        sites.putObject(host).put("state", state).put("at", System.currentTimeMillis());
        while (sites.size() > 12) sites.remove(sites.fieldNames().next());
        save();
    }

    /**
     * For the application on this computer: every Chrome ID with what is known
     * about its sign-in. The account's address stays on this computer; the CRM
     * gets view(), which does not carry it.
     */
    synchronized ArrayNode status() {
        ArrayNode out = Json.arr();
        for (JsonNode p : list) {
            String id = p.path("id").asText();
            Path dir = dir(id);
            ObjectNode o = out.addObject();
            o.put("id", id).put("name", p.path("name").asText()).put("createdAt", p.path("createdAt").asLong()).put("opened", dir != null && Files.isDirectory(dir));
            o.put("checking", checking.contains(id));
            JsonNode g = p.path("google");
            if (g.isObject()) o.set("google", g.deepCopy());
            ArrayNode sites = o.putArray("sites");
            boolean anyOk = "ok".equals(g.path("state").asText(""));
            if (p.path("sites").isObject()) {
                for (java.util.Iterator<java.util.Map.Entry<String, JsonNode>> it = p.get("sites").fields(); it.hasNext(); ) {
                    java.util.Map.Entry<String, JsonNode> e = it.next();
                    sites.addObject().put("host", e.getKey()).put("state", e.getValue().path("state").asText("")).put("at", e.getValue().path("at").asLong(0));
                    if ("ok".equals(e.getValue().path("state").asText(""))) anyOk = true;
                }
            }
            o.put("signedIn", anyOk);
        }
        return out;
    }

    synchronized String add(String name) {
        String id = newId();
        list.addObject().put("id", id).put("name", Json.clip(name == null || name.isBlank() ? "Chrome profile" : name.trim(), 60)).put("dir", "chrome-profiles/" + id).put("createdAt", System.currentTimeMillis());
        save();
        return id;
    }

    synchronized boolean rename(String id, String name) {
        ObjectNode p = find(id);
        if (p == null || name == null || name.isBlank()) return false;
        p.put("name", Json.clip(name.trim(), 60));
        save();
        return true;
    }

    /** Forget a Chrome ID and delete its profile folder (the sign-in goes with it). */
    synchronized boolean remove(String id) {
        ObjectNode p = find(id);
        if (p == null) return false;
        Path dir = dir(id);
        for (int i = 0; i < list.size(); i++) if (list.get(i).path("id").asText().equals(id)) { list.remove(i); break; }
        save();
        if (dir != null && dir.startsWith(cfg.dataDir())) SyncStore.deleteTree(dir);
        return true;
    }

    /** The profile folder of a Chrome ID, or null when this computer does not have it. */
    synchronized Path dir(String id) {
        ObjectNode p = find(id);
        if (p == null) return null;
        String d = p.path("dir").asText("");
        if (d.isBlank() || d.contains("..")) return null;
        return cfg.dataDir().resolve(d).normalize();
    }

    /** A stable debugging port per Chrome ID, so two profiles never share a Chrome instance. */
    synchronized int port(String id) {
        for (int i = 0; i < list.size(); i++) if (list.get(i).path("id").asText().equals(id)) return 9340 + i;
        return 9339;
    }
}
