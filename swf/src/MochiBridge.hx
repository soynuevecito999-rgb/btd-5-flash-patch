// NKPS - Mochi bridge replacement (AS3 / AVM2)
// Implements the MochiServices contract the Ninja Kiwi games expect,
// but talks to the local NKPS backend instead of *.mochiads.com.
//
// The game does:
//   _mochiLocalConnection = MovieClip(loader.content);  // this SWF's root
//   _mochiLocalConnection.connect(listenChannel);
//   _mochiLocalConnection.send(channel, "onReceive", payload);
// and expects callbacks through _clip.onReceive / _clip.onEvent / _clip.handshake.

class MochiBridge {

    static inline var BASE = "http://127.0.0.1:8099";
    static inline var W = 520.0;
    static inline var H = 380.0;

    public var host:flash.display.MovieClip;
    var game:Dynamic;
    var started:Bool = false;
    var boardId:String = "default";
    var scoreName:String = "Player";

    var panel:flash.display.MovieClip;
    var rowsBox:flash.display.MovieClip;
    var titleTf:flash.text.TextField;
    var statusTf:flash.text.TextField;
    var isStore:Bool = false;
    var dimShape:flash.display.Shape;
    var pendingCloseCallback:Dynamic = null;

    public function new(host:flash.display.MovieClip) {
        this.host = host;
        this.game = host.parent;
    }

    public function boot():Void {
        beacon("boot");
    }

    public function connect(name:String):Void {
        started = false;
        beacon("connect");
        // The game calls connect() _before_ it installs its handshake handler
        // (MochiServices.listen does connect(); then _clip.handshake = ...), so
        // answering synchronously would hit a null function. Give it a tick.
        haxe.Timer.delay(doHandshake, 120);
    }

    // The game puts us inside Loader -> _clip, and _clip is the object that
    // owns handshake/onReceive/onEvent. Walk up and pick the first ancestor
    // that really has a handshake handler.
    function resolveTarget():Dynamic {
        var o:Dynamic = host;
        for (i in 0...5) {
            if (o == null) break;
            o = o.parent;
            if (o == null) break;
            var has:Bool = false;
            try { has = o.handshake != null; } catch (e:Dynamic) {}
            if (has) return o;
        }
        // fallback: grandparent (root -> Loader -> _clip)
        var p:Dynamic = host.parent;
        return (p != null && p.parent != null) ? p.parent : p;
    }

    function doHandshake() {
        if (started) return;
        var t = resolveTarget();
        if (t == null) {
            haxe.Timer.delay(doHandshake, 200);
            return;
        }
        started = true;
        game = t;
        try {
            game.handshake({ newChannel: "nkps" });
            beacon("handshake");
        } catch (e:Dynamic) {
            trace("NKPS handshake failed: " + e);
            beacon("handshake_error");
        }
    }

    static var pendingBeacons:Array<Dynamic> = [];

    function beacon(m:String) {
        try {
            var l = new flash.net.URLLoader();
            pendingBeacons.push(l);
            var done = function(_) {
                var i = pendingBeacons.indexOf(l);
                if (i != -1) pendingBeacons.splice(i, 1);
            };
            l.addEventListener(flash.events.Event.COMPLETE, done);
            l.addEventListener(flash.events.IOErrorEvent.IO_ERROR, done);
            l.addEventListener(flash.events.SecurityErrorEvent.SECURITY_ERROR, done);
            l.load(new flash.net.URLRequest(BASE + "/nkapi/event?m=" + StringTools.urlEncode(m)));
        } catch (e:Dynamic) {}
    }

    public function close():Void {
        closeUi();
        started = false;
    }

    public function send(channel:String, method:String, args:Dynamic):Void {
        if (method != "onReceive" || args == null) return;
        try {
            if (args.methodName != null) beacon("rpc:" + Std.string(args.methodName));
            handle(args.methodName, args.args, args.callbackID);
        } catch (e:Dynamic) {
            trace("NKPS handler error: " + e);
        }
    }

    function reply(cb:Dynamic, out:Array<Dynamic>) {
        if (cb == null) return;
        try { game.onReceive({ callbackID: cb, args: out }); } catch (e:Dynamic) {}
    }

    function fire(target:String, event:String, args:Dynamic) {
        try { game.onEvent({ target: target, event: event, args: args }); } catch (e:Dynamic) {}
    }

    // ---- dispatch ----

    function handle(method:String, d:Dynamic, cb:Dynamic) {
        switch (method) {
            case "handshakeDone", "registerGame", "coins_updateCopy":
                reply(cb, []);
            case "scores_setBoardID":
                if (d != null && d.boardID != null) boardId = Std.string(d.boardID);
                reply(cb, []);
            case "scores_submit":
                submitScore(d, cb);
            case "scores_showLeaderboard":
                showLeaderboard(d, cb, false);
            case "scores_requestList":
                showLeaderboard(null, cb, false);
            case "scores_closeLeaderboard":
                closeUi();
                reply(cb, []);
            case "scores_getPlayerInfo":
                reply(cb, [{ name: scoreName }]);
            case "coins_getStoreItems":
                loadStore(cb);
            case "coins_showStore":
                showLeaderboard(d, cb, true);
            case "coins_showItem":
                if (d != null && d.options != null && d.options.item != null) buyItem(Std.string(d.options.item));
                reply(cb, []);
            default:
                reply(cb, []);
        }
    }

    // ---- http ----

    static var pendingHttp:Array<Dynamic> = [];

    function httpJson(path:String, body:Dynamic, onOk:Dynamic, onErr:Dynamic) {
        var req = new flash.net.URLRequest(BASE + path);
        req.method = body == null ? "GET" : "POST";
        req.contentType = "application/json";
        var loader = new flash.net.URLLoader();
        loader.dataFormat = flash.net.URLLoaderDataFormat.TEXT;
        if (body != null) req.data = haxe.Json.stringify(body);
        // Hold a strong reference until the request finishes. Without it the
        // loader can be collected mid-flight and neither handler ever fires.
        pendingHttp.push(loader);
        var done = function(_) {
            var i = pendingHttp.indexOf(loader);
            if (i != -1) pendingHttp.splice(i, 1);
        };
        loader.addEventListener(flash.events.Event.COMPLETE, function(_) {
            done(null);
            try onOk(haxe.Json.parse(loader.data)) catch (e:Dynamic) onErr(e);
        });
        loader.addEventListener(flash.events.IOErrorEvent.IO_ERROR, function(e) {
            done(null);
            onErr(e);
        });
        loader.addEventListener(flash.events.SecurityErrorEvent.SECURITY_ERROR, function(e) {
            done(null);
            onErr(e);
        });
        loader.load(req);
    }

    // ---- scores ----

    function submitScore(d:Dynamic, cb:Dynamic) {
        if (d != null && d.name != null) scoreName = Std.string(d.name);
        var score:Float = d != null ? cast d.score : 0;
        var board:String = boardId;
        httpJson("/nkapi/score", { board: board, name: scoreName, score: score }, function(r) {
            cachePut(board, { name: scoreName, score: score });
            reply(cb, [{ success: true, rank: r.rank, score: score, name: scoreName }]);
        }, function(_) {
            cachePut(board, { name: scoreName, score: score });
            reply(cb, [{ success: true }]);
        });
    }

    function cacheGet(board:String):Array<Dynamic> {
        try {
            var so = flash.net.SharedObject.getLocal("nkps_board_" + board);
            if (so.data.rows != null) return cast so.data.rows;
        } catch (e:Dynamic) {}
        return [];
    }

    function cachePut(board:String, row:Dynamic) {
        try {
            var so = flash.net.SharedObject.getLocal("nkps_board_" + board);
            var rows:Array<Dynamic> = cacheGet(board);
            rows.push(row);
            rows.sort(function(a, b) return Std.int(b.score - a.score));
            if (rows.length > 50) rows.resize(50);
            so.data.rows = rows;
            so.flush();
        } catch (e:Dynamic) {}
    }

    function showLeaderboard(d:Dynamic, cb:Dynamic, store:Bool) {
        if (d != null && d.options != null && d.options.boardID != null) boardId = Std.string(d.options.boardID);
        isStore = store;
        var hasStage = (host.stage != null);
        beacon("ui:show board=" + boardId + " stage=" + hasStage);
        try {
            buildUi(store ? "MOCHI STORE" : "LEADERBOARD");
        } catch (e:Dynamic) {
            beacon("ui:build_fail " + Std.string(e));
        }
        setStatus("loading...");
        if (store) {
            loadStoreInto(cb);
        } else {
            httpJson("/nkapi/scores?board=" + boardId, null, function(r) {
                fillRows(r.rows, cb);
            }, function(_) {
                fillRows(cacheGet(boardId), cb);
            });
        }
    }

    function fillRows(rows:Array<Dynamic>, cb:Dynamic) {
        if (rowsBox == null) return;
        beacon("ui:rows n=" + (rows == null ? -1 : rows.length));
        rowsBox.removeChildren();
        if (rows == null || rows.length == 0) {
            setStatus("no scores yet - be the first!");
        } else {
            setStatus(rows.length + " scores");
            var i = 0;
            for (r in rows) {
                addRow(Std.string(i + 1), Std.string(r.name), Std.string(Std.int(cast r.score)), i);
                i++;
                if (i >= 9) break;
            }
        }
        pendingCloseCallback = cb;
    }

    // ---- store ----

    function loadStore(cb:Dynamic) {
        httpJson("/nkapi/store", null, function(r) {
            fire("coins", "StoreItems", [r]);
            reply(cb, [r]);
        }, function(_) reply(cb, [{}]));
    }

    function loadStoreInto(cb:Dynamic) {
        httpJson("/nkapi/store", null, function(r) {
            rowsBox.removeChildren();
            setStatus("coins: " + Std.string(r.coins));
            var i = 0;
            for (it in (r.items : Array<Dynamic>)) {
                addStoreRow(it, i);
                i++;
            }
            pendingCloseCallback = cb;
        }, function(_) {
            setStatus("store unavailable");
            pendingCloseCallback = cb;
        });
    }

    function buyItem(id:String) {
        httpJson("/nkapi/buy", { item: id }, function(r) {
            if (r.ok) fire("coins", "ItemOwned", [r]) else fire("coins", "Error", [r]);
        }, function(_) {});
    }

    // ---- ui ----

    function buildUi(title:String) {
        closeUi();
        panel = new flash.display.MovieClip();
        var bg = new flash.display.Shape();
        bg.graphics.beginFill(0x10161f, 0.94);
        bg.graphics.lineStyle(2, 0x7fd0ff, 1);
        bg.graphics.drawRoundRect(0, 0, W, H, 12, 12);
        bg.graphics.endFill();
        panel.addChild(bg);

        var bar = new flash.display.Shape();
        bar.graphics.beginFill(0x1b2836, 1);
        bar.graphics.drawRoundRect(0, 0, W, 42, 12, 12);
        bar.graphics.endFill();
        panel.addChild(bar);

        titleTf = mkText(title, 20, 0xffffff, true);
        titleTf.x = 16;
        titleTf.y = 8;
        panel.addChild(titleTf);

        var closeTf = mkText("X", 18, 0xff8080, true);
        closeTf.width = 24;
        closeTf.x = W - 34;
        closeTf.y = 8;
        closeTf.mouseEnabled = true;
        closeTf.addEventListener(flash.events.MouseEvent.CLICK, function(_) doClose());
        panel.addChild(closeTf);

        statusTf = mkText("", 12, 0x9fc9e8, false);
        statusTf.x = 16;
        statusTf.y = H - 30;
        panel.addChild(statusTf);

        rowsBox = new flash.display.MovieClip();
        rowsBox.y = 52;
        panel.addChild(rowsBox);

        // Games in this pack use different stage sizes (Counter Snipe runs at
        // 400x300 and is upscaled by the player), so the panel is laid out in
        // its own 520x380 space and then uniformly scaled to fit the stage.
        var sw = host.stage != null ? host.stage.stageWidth : 800;
        var sh = host.stage != null ? host.stage.stageHeight : 600;
        if (sw <= 0) sw = 800;
        if (sh <= 0) sh = 600;
        var scale = Math.min(1.0, Math.min((sw - 24) / W, (sh - 24) / H));
        panel.scaleX = scale;
        panel.scaleY = scale;
        panel.x = (sw - W * scale) / 2;
        panel.y = (sh - H * scale) / 2;

        var layer:flash.display.DisplayObjectContainer = host.stage != null ? host.stage : host;
        var dim = new flash.display.Shape();
        dim.graphics.beginFill(0x000000, 0.35);
        dim.graphics.drawRect(0, 0, sw, sh);
        dim.graphics.endFill();
        dimShape = dim;
        layer.addChild(dim);
        layer.addChild(panel);
    }

    function mkText(t:String, size:Int, color:Int, bold:Bool):flash.text.TextField {
        var tf = new flash.text.TextField();
        tf.text = t;
        tf.selectable = false;
        tf.width = W - 60;
        var f = new flash.text.TextFormat("Arial", size, color, bold);
        tf.defaultTextFormat = f;
        tf.setTextFormat(f);
        return tf;
    }

    function addRow(rank:String, name:String, score:String, i:Int) {
        var y = 6 + i * 30;
        var bg = new flash.display.Shape();
        bg.graphics.beginFill(i % 2 == 0 ? 0x18232f : 0x1d2b3a, 1);
        bg.graphics.drawRect(14, y, W - 28, 26);
        bg.graphics.endFill();
        rowsBox.addChild(bg);
        var tf = mkText(rank + ".   " + name + "   -   " + score, 14, 0xdfefff, false);
        tf.x = 22;
        tf.y = y + 4;
        rowsBox.addChild(tf);
    }

    function addStoreRow(it:Dynamic, i:Int) {
        var y = 6 + i * 34;
        var owned:Bool = it.owned == true;
        var bg = new flash.display.Shape();
        bg.graphics.beginFill(owned ? 0x1d3b28 : 0x18232f, 1);
        bg.graphics.drawRect(14, y, W - 28, 30);
        bg.graphics.endFill();
        rowsBox.addChild(bg);
        var tf = mkText(Std.string(it.name) + "   (" + Std.string(it.price) + " coins)", 14, owned ? 0x9be8a8 : 0xdfefff, false);
        tf.x = 22;
        tf.y = y + 6;
        rowsBox.addChild(tf);
        if (!owned) {
            var id:String = Std.string(it.id);
            var btn = mkText("BUY", 13, 0xffe082, true);
            btn.width = 60;
            btn.x = W - 90;
            btn.y = y + 6;
            btn.mouseEnabled = true;
            btn.addEventListener(flash.events.MouseEvent.CLICK, function(_) buyItem(id));
            rowsBox.addChild(btn);
        }
    }

    function setStatus(s:String) {
        if (statusTf != null) statusTf.text = s;
    }

    function doClose() {
        var cb = pendingCloseCallback;
        pendingCloseCallback = null;
        closeUi();
        reply(cb, [null]);
    }

    function closeUi() {
        if (dimShape != null && dimShape.parent != null) dimShape.parent.removeChild(dimShape);
        dimShape = null;
        if (panel != null && panel.parent != null) panel.parent.removeChild(panel);
        panel = null;
        rowsBox = null;
        titleTf = null;
        statusTf = null;
    }
}
