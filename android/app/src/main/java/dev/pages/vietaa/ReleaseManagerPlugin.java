package dev.pages.vietaa;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

@CapacitorPlugin(name = "ReleaseManager")
public class ReleaseManagerPlugin extends Plugin {
    private JSObject object(JSONObject value) throws Exception {
        return JSObject.fromJSONObject(value);
    }

    private String releaseId(PluginCall call) {
        String id = call.getString("releaseId");
        if (id == null || id.isEmpty()) throw new IllegalArgumentException("releaseId is required");
        return id;
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        try {
            call.resolve(object(ReleaseManager.status(getContext())));
        } catch (Exception error) {
            call.reject("Unable to read native release status", error);
        }
    }

    @PluginMethod
    public void validateRelease(PluginCall call) {
        try {
            String id = releaseId(call);
            JSONObject info = ReleaseManager.releaseInfo(getContext(), id, true);
            call.resolve(object(new JSONObject().put("valid", true).put("release", info)));
        } catch (Exception error) {
            call.reject("Release validation failed", error);
        }
    }

    @PluginMethod
    public void activate(PluginCall call) {
        try {
            String id = releaseId(call);
            JSONObject active = ReleaseManager.activate(getContext(), bridge, id);
            call.resolve(object(new JSONObject().put("active", active).put("reloaded", bridge != null)));
        } catch (Exception error) {
            call.reject("Unable to activate release", error);
        }
    }

    @PluginMethod
    public void markHealthy(PluginCall call) {
        try {
            String id = releaseId(call);
            JSONObject active = ReleaseManager.markHealthy(getContext(), id);
            call.resolve(object(new JSONObject().put("active", active)));
        } catch (Exception error) {
            call.reject("Unable to report release health", error);
        }
    }

    @PluginMethod
    public void rollback(PluginCall call) {
        try {
            JSONObject active = ReleaseManager.rollback(getContext(), bridge);
            call.resolve(object(new JSONObject().put("active", active == null ? JSONObject.NULL : active)));
        } catch (Exception error) {
            call.reject("Unable to roll back release", error);
        }
    }
}
