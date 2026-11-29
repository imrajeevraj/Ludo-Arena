package com.smvmsoftware.ludoarena;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;

/**
 * Crash-consistent atomic checkpoint file store (`P06.3 §3`).
 *
 * Writes UTF-8 payloads to `<baseDir>/<safeKey>.tmp`, forces OS-level `FileDescriptor.sync()` (`fsync`),
 * and atomically renames `<safeKey>.tmp` -> `<safeKey>.json`. Abrupt `am force-stop` / `SIGKILL` during
 * a write leaves the previous committed `.json` file intact rather than truncating or corrupting it.
 */
public final class DurableCheckpointStore {
    private final File storageDir;

    public DurableCheckpointStore(File baseFilesDir) {
        this.storageDir = new File(baseFilesDir, "ludo-arena-checkpoints");
        if (!this.storageDir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            this.storageDir.mkdirs();
        }
    }

    static String sanitizeKey(String rawKey) {
        if (rawKey == null || rawKey.trim().isEmpty()) {
            throw new IllegalArgumentException("Storage key must be non-empty");
        }
        String sanitized = rawKey.replaceAll("[^a-zA-Z0-9._-]", "_");
        if (sanitized.length() > 96) {
            sanitized = sanitized.substring(0, 96);
        }
        return sanitized;
    }

    public synchronized void writeAtomic(String key, String value) throws IOException {
        if (value == null) {
            throw new IllegalArgumentException("Storage value must not be null");
        }
        if (!storageDir.exists() && !storageDir.mkdirs()) {
            throw new IOException("Unable to create checkpoint directory");
        }
        String safeKey = sanitizeKey(key);
        File targetFile = new File(storageDir, safeKey + ".json");
        File tempFile = new File(storageDir, safeKey + ".tmp");

        byte[] bytes = value.getBytes(StandardCharsets.UTF_8);
        try (FileOutputStream fos = new FileOutputStream(tempFile, false)) {
            fos.write(bytes);
            fos.flush();
            fos.getFD().sync();
        }

        Files.move(tempFile.toPath(), targetFile.toPath(),
            StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
    }

    public synchronized String read(String key) throws IOException {
        String safeKey = sanitizeKey(key);
        File targetFile = new File(storageDir, safeKey + ".json");
        if (!targetFile.exists() || !targetFile.isFile()) {
            return null;
        }
        byte[] bytes = Files.readAllBytes(targetFile.toPath());
        return new String(bytes, StandardCharsets.UTF_8);
    }

    public synchronized void remove(String key) throws IOException {
        String safeKey = sanitizeKey(key);
        File targetFile = new File(storageDir, safeKey + ".json");
        File tempFile = new File(storageDir, safeKey + ".tmp");
        if (tempFile.exists()) {
            Files.deleteIfExists(tempFile.toPath());
        }
        if (targetFile.exists()) {
            Files.deleteIfExists(targetFile.toPath());
        }
    }
}
