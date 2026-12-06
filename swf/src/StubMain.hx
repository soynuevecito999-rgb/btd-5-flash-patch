// Entry point for services.swf: must load without an IOError, then stay inert.
class StubMain {
    static function main() {
        var root:flash.display.MovieClip = flash.Lib.current;
        root.stop();
    }
}
