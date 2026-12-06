// NKPS diagnostic harness.
// Reproduces the real game's display-list structure exactly:
//   _clip = new MovieClip()            (detached)
//   _clip.addChild(loader)             (loads MochiLC.swf)
//   connect(), handshake handler, onReceive/onEvent
//   ... later, MochiScores.showLeaderboard() calls setContainer()
//       which does stageContainer.addChild(_clip)
// then sends the same RPCs the game sends.

class HarnessMain {

    static inline var BASE = "http://127.0.0.1:8099";
    static var pending:Array<Dynamic> = [];
    static var clip:flash.display.MovieClip;
    static var rpcDone:Bool = false;

    static function beacon(m:String):Void {
        try {
            var l = new flash.net.URLLoader();
            pending.push(l);
            var done = function(_) {
                var i = pending.indexOf(l);
                if (i != -1) pending.splice(i, 1);
            };
            l.addEventListener(flash.events.Event.COMPLETE, done);
            l.addEventListener(flash.events.IOErrorEvent.IO_ERROR, done);
            l.addEventListener(flash.events.SecurityErrorEvent.SECURITY_ERROR, done);
            l.load(new flash.net.URLRequest(BASE + "/nkapi/event?m=" + StringTools.urlEncode(m)));
        } catch (e:Dynamic) {}
    }

    static function main():Void {
        beacon("h01:start");
        flash.system.Security.allowDomain("*");
        flash.system.Security.allowInsecureDomain("*");

        var root:flash.display.MovieClip = flash.Lib.current;

        // Detached holder, exactly like MochiServices._clip before setContainer().
        clip = new flash.display.MovieClip();
        untyped clip.handshake = function(o:Dynamic) {
            var ch = (o != null && o.newChannel != null) ? Std.string(o.newChannel) : "null";
            beacon("h_handshake " + ch);
            // MochiScores.showLeaderboard -> MochiServices.setContainer()
            root.addChild(clip);
            beacon("h_attached stage=" + (clip.stage != null));
            sendRpc();
        };
        untyped clip.onReceive = function(o:Dynamic) { beacon("h_onReceive " + Std.string(o)); };
        untyped clip.onEvent = function(o:Dynamic) { beacon("h_onEvent " + Std.string(o)); };

        var loader = new flash.display.Loader();
        loader.contentLoaderInfo.addEventListener(flash.events.Event.COMPLETE, function(_) {
            beacon("h_complete");
            var lc:Dynamic = null;
            try {
                lc = cast(loader.content, flash.display.MovieClip);
                beacon("h_cast_ok");
            } catch (e:Dynamic) {
                beacon("h_cast_fail " + Std.string(e));
                return;
            }
            try {
                lc.connect("__ms_harness");
                beacon("h_called_connect");
            } catch (e:Dynamic) {
                beacon("h_call_fail " + Std.string(e));
            }
        });
        loader.contentLoaderInfo.addEventListener(flash.events.IOErrorEvent.IO_ERROR, function(_) {
            beacon("h_ioerror");
        });
        clip.addChild(loader);
        beacon("h02:loader");
        loader.load(new flash.net.URLRequest("http://www.mochiads.com/static/lib/services/MochiLC.swf"));
        haxe.Timer.delay(function() beacon("h_tick6s"), 6000);
    }

    static function sendRpc():Void {
        if (rpcDone) return;
        rpcDone = true;
        try {
            var holder:flash.display.MovieClip = cast flash.Lib.current.getChildAt(0);
            var loader:flash.display.Loader = cast holder.getChildAt(0);
            var lc:Dynamic = untyped loader.content;
            lc.send("nkps_fromgame", "onReceive", {
                methodName: "scores_setBoardID", args: { boardID: "harness" }, callbackID: "h1"
            });
            lc.send("nkps_fromgame", "onReceive", {
                methodName: "scores_submit", args: { name: "Harness", score: 4242 }, callbackID: "h2"
            });
            beacon("h_rpc_submitted");
            haxe.Timer.delay(function() {
                try {
                    lc.send("nkps_fromgame", "onReceive", {
                        methodName: "scores_showLeaderboard", args: { options: { boardID: "harness" } }, callbackID: "h3"
                    });
                    beacon("h_rpc_show");
                } catch (e:Dynamic) { beacon("h_show_fail " + Std.string(e)); }
            }, 600);
        } catch (e:Dynamic) {
            beacon("h_rpc_fail " + Std.string(e));
        }
    }
}
