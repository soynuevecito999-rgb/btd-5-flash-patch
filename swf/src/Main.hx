// Entry point for MochiLC.swf: exposes the Mochi bridge API on the root clip.
class Main {
    static function main() {
        // The games run from https://ninjakiwifiles.com and load this SWF from an
        // http://www.mochiads.com URL, so both directions need to be allowed or
        // the host cannot touch our methods (and we cannot touch its callbacks).
        flash.system.Security.allowDomain("*");
        flash.system.Security.allowInsecureDomain("*");
        var b = new MochiBridge(flash.Lib.current);
        flash.Boot.nkpsApi = b;
        b.boot();
    }
}
