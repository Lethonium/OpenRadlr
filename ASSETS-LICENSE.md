# Artwork licence

The code of OpenRadlr is licensed under the [GNU AGPL v3](LICENSE). The
artwork is licensed separately, under the
[Creative Commons Attribution-ShareAlike 4.0 International licence](https://creativecommons.org/licenses/by-sa/4.0/)
(CC BY-SA 4.0).

## What counts as artwork

The image files in:

- `docs/assets/` (emblem, screenshots)
- `client/public/icons/` (app icons, favicons, brand mark)
- `landing/public/` and `landing/src/assets/` (landing page images and icons)
- `client/public/bay/*.jpg` (pictures and maps of the Bay Islands)

The 3D world, riders and vehicles are drawn by code in `client/public/js/`
and fall under the AGPL like the rest of the code. So do the Bay Islands
(`client/public/bay/`) with their heights in `client/public/bay/ground/`, which
`make bay-ground` computes; only their pictures and people are different.

## What you may do

Use, copy, change and share the artwork, also commercially and in forks, as
long as you:

- **credit it**: "Artwork © The OpenRadlr contributors, CC BY-SA 4.0", with a
  link to this repository, and say if you changed it;
- **share alike**: publish your changed versions under CC BY-SA 4.0 too.

## Name and logo

The licence covers the copyright in the files, not the **OpenRadlr name or
the lemon logo as a brand**. See [TRADEMARKS.md](TRADEMARKS.md): a fork can
reuse the art, but must not present itself as OpenRadlr.

## The bay's people

The figures in `client/public/bay/src/avatars/` come from Microsoft Rocketbox and
stay under its MIT licence, not CC BY-SA; see
[`client/public/bay/CREDITS.txt`](client/public/bay/CREDITS.txt).

## Third-party brand assets

`landing/public/brands/google-play.svg` is the unmodified Google Play download
badge from Google's [Partner Marketing Hub](https://partnermarketinghub.withgoogle.com/brands/google-play/google-play/lockups-icons-badges/).
It is a Google brand asset, excluded from the CC BY-SA artwork licence above,
and used under Google's brand guidelines. Google Play and the Google Play logo
are trademarks of Google LLC.
