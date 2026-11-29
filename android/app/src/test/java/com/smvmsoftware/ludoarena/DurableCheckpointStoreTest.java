package com.smvmsoftware.ludoarena;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

/**
 * Native JVM Unit Tests for `DurableCheckpointStore` (`P06.3` & `P06.15`).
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

        // Verify no orphan .tmp file remains after atomic commit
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

        // Simulate abrupt OS kill leaving a half-written .tmp file alongside committed .json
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
}
