package com.smvmsoftware.ludoarena;

import static org.junit.Assert.*;

import android.content.Context;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;

/**
 * Instrumented test, which will execute on an Android device.
 *
 * @see <a href="http://d.android.com/tools/testing">Testing documentation</a>
 */
@RunWith(AndroidJUnit4.class)
public class CheckpointInstrumentedTest {

    @Test
    public void committedCheckpointSurvivesReopeningStore() throws Exception {
        Context appContext = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("com.smvmsoftware.ludoarena", appContext.getPackageName());
        String key = "instrumentation-checkpoint";
        DurableCheckpointStore store = new DurableCheckpointStore(appContext.getFilesDir());
        try {
            store.writeAtomic(key, "{\"revision\":1}");
            store.writeAtomic(key, "{\"revision\":2}");
            assertEquals("{\"revision\":2}", new DurableCheckpointStore(appContext.getFilesDir()).read(key));
        } finally {
            store.remove(key);
        }
        assertNull(store.read(key));
    }
}
