package dev.pages.vietaa;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.ServerPath;
import com.getcapacitor.share.Share;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Register before BridgeActivity creates its plugin manager and bridge.
        registerPlugin(ReleaseManagerPlugin.class);
        registerPlugin(Share.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    @Override
    protected void load() {
        ReleaseManager.StartupSelection selection = ReleaseManager.resolveStartup(this);
        if (selection.releasePath != null) {
            bridgeBuilder.setServerPath(new ServerPath(ServerPath.PathType.BASE_PATH, selection.releasePath));
        } else {
            // Always name the immutable packaged assets as the fallback.
            bridgeBuilder.setServerPath(new ServerPath(ServerPath.PathType.ASSET_PATH, Bridge.DEFAULT_WEB_ASSET_DIR));
        }
        super.load();
        ReleaseManager.scheduleHealthCheck(this, bridge, selection.releaseId);
    }
}
