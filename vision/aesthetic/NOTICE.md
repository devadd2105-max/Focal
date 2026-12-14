# Aesthetic rating model

`weights.bin` is the MobileNet "aesthetic" NIMA model from [idealo/image-quality-assessment](https://github.com/idealo/image-quality-assessment),
Copyright 2018 idealo internet GmbH, Apache License 2.0 (see `LICENSE`).

Changed for Focal: converted from Keras HDF5 to raw little-endian 16-bit floats, in the order `js/aesthetic.js` reads them.

It was trained on the AVA dataset: about 255,000 photographs from the DPChallenge photo contests, rated 1 to 10 by the people
who took part. The photographs themselves are not part of Focal. Method: Talebi and Milanfar, "NIMA: Neural Image Assessment" (2017).
