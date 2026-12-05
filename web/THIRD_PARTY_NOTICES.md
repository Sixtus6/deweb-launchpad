# Third-party notices

This website includes code adapted from the projects below, used under the MIT License.
The website bundles these files from the relayer's shared code, and the built page keeps both notices as /*! */ comments.

## TapeKit

Source: https://github.com/TapeOutProtocol/TapeKit (kernel/src/purity.js)
Used in: ../relayer/src/lib/site/purity.ts

```
MIT License

Copyright (c) 2026 TapeOutProtocol

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## deweb-cli

Source: https://github.com/siriusye/deweb-cli (src/local.mjs, content-type table)
Used in: ../relayer/src/lib/site/contentTypes.ts

```
MIT License

Copyright (c) 2026 deweb-cli contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

The files under vendor/tapekit/ are copied unmodified from
https://github.com/TapeOutProtocol/TapeKit and remain under their own MIT
license (vendor/tapekit/LICENSE). The upstream commit and the SHA-256 of every
copied file are recorded in vendor/tapekit/upstream.json.
```

## TapeSend module (@tapekit/send)

Source: https://github.com/TapeOutProtocol/TapeKit (send/module/src), copied unmodified into src/vendor/tapesend/
Used in: src/contact.ts (sealing "Contact us" messages) and src/inbox.ts (the owner's local inbox page)
Exact revision and files: src/vendor/tapesend/PROVENANCE.md

```
MIT License

Copyright (c) 2026 TapeOutProtocol

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## @noble/ciphers, @noble/curves, @noble/hashes

npm packages (MIT, Copyright (c) Paul Miller), bundled into app.js for TapeSend encryption. Each keeps its own MIT banner comment in the built file.

## Barlow Condensed (logo lettering)

`src/logo.svg` draws "DeWEB" and "Launchpad" as shapes traced from Barlow Condensed (weights 800 and 600), by Jeremy Tribby, from the @fontsource/barlow-condensed 5.3.0 package. Barlow is licensed under the SIL Open Font License 1.1 (https://openfontlicense.org). No font file is included in this project; only the outlines of these letters are used in the logo.
