# Account Sign-In Helper

A native Manifest V3 extension for choosing a preferred email on supported
Microsoft sign-in pages. Passwords, MFA, and organization policies remain
provider-controlled.

## Local installation

1. Download or clone this repository.
2. Open `chrome://extensions` or `edge://extensions`.
3. Enable **Developer mode**, choose **Load unpacked**, and select this folder.
4. Open the extension and select an account or explicitly apply a custom email.

New installations start off. Browser account suggestions are optional and require
separate cookie/profile permission approval. The badge shows a shortened email;
hover for the full selected email and status.

Chrome has been checked in an existing profile. Clean-profile testing and native
Edge compatibility testing remain required before store submission.

## Privacy

[Public privacy policy](https://vibhas-singh-hcl.github.io/account-sign-in-helper/).
The extension has no publisher backend or analytics. The chosen email is sent to
Microsoft as a login hint. Optional raw cookies are processed locally, not retained
or sent to the publisher.

The root `index.html`, `privacy.css`, and `icon_32.png` serve the GitHub Pages policy.
The bundled extension policy is `privacy.html`, with assets under `css/` and `icons/`.

## Development and packaging

There are no npm dependencies or transpilation steps. Runtime code uses native
modules in `background.mjs`, `popup.mjs`, and `core/`; `account-picker.js` is the
standalone content script.

Run the review-only packager from PowerShell with Node.js available:

```powershell
.\release\build-package.ps1 -ReviewOnly
```

Generated ZIPs and store illustrations are not tracked. See
[release instructions](release/PUBLISHING.txt) for validation and submission steps.

## Licensing and release status

The publisher authorized publication of the current rewritten source. This does
not independently establish the original extension's provenance or clear a
packaged public release. No blanket MIT license is asserted for this repository.

Retain [third-party notices](THIRD-PARTY-NOTICES.txt) and review
[unresolved licensing details](release/LICENSING-REVIEW.txt).
The public-release build remains blocked pending verification and an approved
license. Do not upload the review-only ZIP to an extension store.

Independent project; not affiliated with or endorsed by Microsoft or Google.
