package com.serpsquad.agent;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Locale;

/** Small checks on files and folders that have to hold on every computer. */
final class Fs {
    private Fs() {}

    private static final boolean WINDOWS = System.getProperty("os.name", "").toLowerCase(Locale.ROOT).contains("win");

    /**
     * Is this a file? On Windows a file inside a folder that OneDrive (or
     * another cloud-sync program) looks after carries a marker that makes
     * Java answer "neither a file nor a folder", although it opens and reads
     * like any other file. There, everything that exists and is not a folder
     * counts as a file. Elsewhere the plain test is kept.
     */
    static boolean isFile(Path p) {
        if (p == null) return false;
        try {
            if (Files.isRegularFile(p)) return true;
            return WINDOWS && Files.exists(p) && !Files.isDirectory(p);
        } catch (Exception e) {
            return false;
        }
    }

    /** The jar this program runs from, or null when it does not run from one. */
    static Path runningJar() {
        try {
            Path self = Paths.get(Fs.class.getProtectionDomain().getCodeSource().getLocation().toURI());
            return isFile(self) ? self.toAbsolutePath().normalize() : null;
        } catch (Exception e) {
            return null;
        }
    }

    /**
     * The cloud-sync program that looks after this folder ("OneDrive",
     * "Dropbox", "Google Drive", "iCloud Drive"), or empty. Such a program
     * uploads whatever is in the folder, so the agent's own folder (its keys,
     * its saved sign-ins, the Chrome IDs) does not belong in one.
     */
    static String syncedBy(Path folder) {
        if (folder == null) return "";
        Path abs = folder.toAbsolutePath().normalize();
        for (String v : new String[] { "OneDrive", "OneDriveConsumer", "OneDriveCommercial" }) {
            try {
                String root = System.getenv(v);
                if (root != null && !root.isBlank() && abs.startsWith(Paths.get(root).toAbsolutePath().normalize())) return "OneDrive";
            } catch (Exception ignored) { /* a value that is not a path */ }
        }
        for (Path part : abs) {
            String n = part.toString().toLowerCase(Locale.ROOT);
            if (n.equals("onedrive") || n.startsWith("onedrive - ") || n.startsWith("onedrive-")) return "OneDrive";
            if (n.equals("dropbox") || n.startsWith("dropbox (")) return "Dropbox";
            if (n.equals("google drive") || n.equals("googledrive") || n.startsWith("googledrive-") || n.equals("my drive")) return "Google Drive";
            if (n.equals("icloud drive") || n.equals("iclouddrive") || n.equals("mobile documents")) return "iCloud Drive";
        }
        return "";
    }
}
