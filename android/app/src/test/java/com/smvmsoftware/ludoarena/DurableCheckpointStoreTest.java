package com.smvmsoftware.ludoarena;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

/**
 * Native JVM Unit Tests for `DurableCheckpointStore` & `DurableCheckpointPlugin` (`P06.3`, `P08.07`).
 */
public class DurableCheckpointStoreTest {

    @Rule
    public TemporaryFolder tempFolder = new TemporaryFolder();

    @Test
    public void writeReadOverwriteAndRemoveRoundTrip() throws Exception {
        File baseDir = tempFolder.newFolder("files");
        DurableCheckpointStore store = new DurableCheckpointStore(baseDir);

        assertNull(store.read("ludo-arena-save"));

        String payloadV1 = "{\"version\":2,\"sessionId\":\"sess-1\",\"revision\":1}";
        store.writeAtomic("ludo-arena-save", payloadV1);
        assertEquals(payloadV1, store.read("ludo-arena-save"));

        String payloadV2 = "{\"version\":2,\"sessionId\":\"sess-1\",\"revision\":2}";
        store.writeAtomic("ludo-arena-save", payloadV2);
        assertEquals(payloadV2, store.read("ludo-arena-save"));

        File checkpointDir = new File(baseDir, "ludo-arena-checkpoints");
        assertFalse(new File(checkpointDir, "ludo-arena-save.tmp").exists());
        assertTrue(new File(checkpointDir, "ludo-arena-save.json").exists());

        store.remove("ludo-arena-save");
        assertNull(store.read("ludo-arena-save"));
    }

    @Test
    public void orphanedTempFileNeverCorruptsCommittedJsonSnapshot() throws Exception {
        File baseDir = tempFolder.newFolder("files-crash");
        DurableCheckpointStore store = new DurableCheckpointStore(baseDir);

        String committed = "{\"version\":2,\"sessionId\":\"sess-9\",\"revision\":7,\"pendingRoll\":{\"playerId\":1,\"dice\":6}}";
        store.writeAtomic("ludo-arena-save", committed);

        File checkpointDir = new File(baseDir, "ludo-arena-checkpoints");
        File orphanTmp = new File(checkpointDir, "ludo-arena-save.tmp");
        Files.write(orphanTmp.toPath(), "{\"version\":2,\"trunc".getBytes(StandardCharsets.UTF_8));

        assertEquals(committed, store.read("ludo-arena-save"));
    }

    @Test(expected = IllegalArgumentException.class)
    public void rejectsBlankKey() throws Exception {
        File baseDir = tempFolder.newFolder("files-invalid");
        DurableCheckpointStore store = new DurableCheckpointStore(baseDir);
        store.writeAtomic("   ", "{}");
    }

    @Test
    public void rejectsTraversalDotsSlashesAndOversizedKeys() throws Exception {
        File baseDir = tempFolder.newFolder("files-traversal");
        DurableCheckpointStore store = new DurableCheckpointStore(baseDir);

        String[] maliciousKeys = {
            ".",
            "..",
            "../outside",
            "..\\outside",
            "ludo-arena-save.json",
            "/etc/passwd",
            "a".repeat(65)
        };
        for (String bad : maliciousKeys) {
            try {
                store.writeAtomic(bad, "{}");
                fail("Expected IllegalArgumentException for key: " + bad);
            } catch (IllegalArgumentException expected) {
                // Expected rejection
            }
        }
    }

    @Test(expected = IllegalArgumentException.class)
    public void rejectsOversizedPayloadWrite() throws Exception {
        File baseDir = tempFolder.newFolder("files-oversize");
        DurableCheckpointStore store = new DurableCheckpointStore(baseDir);
        String oversized = "x".repeat(DurableCheckpointStore.MAX_VALUE_BYTES + 1);
        store.writeAtomic("ludo-arena-save", oversized);
    }

    @Test
    public void enforcesBridgeKeyAllowlistAndPerKeySizeLimits() {
        String personal = "com.smvmsoftware.ludoarena";
        String commercial = "com.smvmsoftware.ludoarena.commercial";
        for (String id : new String[]{personal, commercial}) {
            for (String key : new String[]{"ludo-arena-save", "ludo-arena-prefs", "ludo-arena-theme",
                    "ludo-arena-muted", "ludo-arena-native-migrated-v1"}) {
                assertTrue(DurableCheckpointPlugin.isAllowedBridgeKey(key, id));
            }
            assertFalse(DurableCheckpointPlugin.isAllowedBridgeKey("arbitrary-key", id));
            assertFalse(DurableCheckpointPlugin.isAllowedBridgeKey("../ludo-arena-save", id));
            assertFalse(DurableCheckpointPlugin.isAllowedBridgeKey(null, id));
        }
        assertTrue(DurableCheckpointPlugin.isAllowedBridgeKey("ludo-arena-career-personal", personal));
        assertTrue(DurableCheckpointPlugin.isAllowedBridgeKey("ludo-arena-career-commercial", commercial));
        assertFalse(DurableCheckpointPlugin.isAllowedBridgeKey("ludo-arena-career-personal", commercial));
        assertFalse(DurableCheckpointPlugin.isAllowedBridgeKey("ludo-arena-career-commercial", personal));

        assertEquals(16 * 1024, DurableCheckpointPlugin.maxBytesForKey("ludo-arena-prefs"));
        assertEquals(512 * 1024, DurableCheckpointPlugin.maxBytesForKey("ludo-arena-save"));
        assertEquals(DurableCheckpointStore.MAX_VALUE_BYTES, DurableCheckpointPlugin.maxBytesForKey("ludo-arena-career-personal"));
    }
}
