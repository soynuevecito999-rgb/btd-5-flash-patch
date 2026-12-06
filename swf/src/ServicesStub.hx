// NKPS - inert services.swf replacement.
// mochi.as3.MochiServices loads this file into the same clip as the
// LocalConnection bridge. It only has to load without an IOError so the
// client does not abort; all real work happens in Bridge (MochiLC.swf).
class ServicesStub extends flash.display.MovieClip {
    public function new() {
        super();
    }
}
