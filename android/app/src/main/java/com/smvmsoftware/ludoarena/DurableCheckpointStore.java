package com.smvmsoftware.ludoarena;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.regex.Pattern;

/**
 * Crash-consistent atomic checkpoint file store (`P06.3 §3`, `P08.07`).
 *
 * Security & durability invariants:
 * 1. Strict key validation (`^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$`) rejecting dots, slashes,
 *    path traversal sequences, whitespace, and oversized keys.
 * 2. Canonical directory prefix verification (`resolveSafeFile`) preventing symlink or path escape.
 * 3. Bounded UTF-8 payload size (`MAX_VALUE_BYTES = 4 MiB`) on both writes and reads.
 * 4. Writes UTF-8 payloads to `<safeKey>.tmp`, forces `FileDescriptor.sync()` (`fsync`),
 *    and atomically renames `<safeKey>.tmp` -> `<safeKey>.json`.
 */
public final class DurableCheckpointStore {
    public static final int MAX_VALUE_BYTES = 4 * 1024 * 1024;
    private static final Pattern SAFE_KEY_PATTERN = Pattern.compile("^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$");

    private final File storageDir;

    public DurableCheckpointStore(File baseFilesDir) {
        if (baseFilesDir == null) {
            throw new IllegalArgumentException("Base files directory must not be null");
        }
        this.storageDir = new File(baseFilesDir, "ludo-arena-checkpoints");
        if (!this.storageDir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            this.storageDir.mkdirs();
        }
    }

    static String sanitizeKey(String rawKey) {
        if (rawKey == null || !SAFE_KEY_PATTERN.matcher(rawKey).matches()) {
            throw new IllegalArgumentException("Invalid checkpoint storage key");
        }
        return rawKey;
    }

    private File resolveSafeFile(String safeKey, String extension) throws IOException {
        File dirCanonical = storageDir.getCanonicalFile();
        File candidate = new File(dirCanonical, safeKey + extension).getCanonicalFile();
        String expectedPrefix = dirCanonical.getPath() + File.separator;
        if (!candidate.getPath().startsWith(expectedPrefix)) {
            throw new SecurityException("Checkpoint path escaped storage directory");
        }
        return candidate;
    }

    public synchronized void writeAtomic(String key, String value) throws IOException {
        if (value == null) {
            throw new IllegalArgumentException("Storage value must not be null");
        }
        String safeKey = sanitizeKey(key);
        byte[] bytes = value.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > MAX_VALUE_BYTES) {
            throw new IllegalArgumentException("Storage payload exceeds maximum allowed size");
        }
        if (!storageDir.exists() && !storageDir.mkdirs()) {
            throw new IOException("Unable to create checkpoint directory");
        }
        File targetFile = resolveSafeFile(safeKey, ".json");
        File tempFile = resolveSafeFile(safeKey, ".tmp");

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
        if (!storageDir.exists()) {
            return null;
        }
        File targetFile = resolveSafeFile(safeKey, ".json");
        if (!targetFile.exists() || !targetFile.isFile()) {
            return null;
        }
        long size = Files.size(targetFile.toPath());
        if (size > MAX_VALUE_BYTES) {
            throw new IOException("Stored checkpoint exceeds maximum allowed size");
        }
        byte[] bytes = Files.readAllBytes(targetFile.toPath());
        return new String(bytes, StandardCharsets.UTF_8);
    }

    public synchronized void remove(String key) throws IOException {
        String safeKey = sanitizeKey(key);
        if (!storageDir.exists()) {
            return;
        }
        File targetFile = resolveSafeFile(safeKey, ".json");
        File tempFile = resolveSafeFile(safeKey, ".tmp");
        if (tempFile.exists()) {
            Files.deleteIfExists(tempFile.toPath());
        }
        if (targetFile.exists()) {
            Files.deleteIfExists(targetFile.toPath());
        }
    }
}
