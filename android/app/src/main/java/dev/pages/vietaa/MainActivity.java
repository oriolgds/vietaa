package dev.pages.vietaa;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.ServerPath;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Register before BridgeActivity creates its plugin manager and bridge.
        // Official npm plugins (Share, Filesystem, LocalNotifications) are
        // auto-registered from assets/capacitor.plugins.json by BridgeActivity.
        registerPlugin(ReleaseManagerPlugin.class);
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
