# BF-F8HP Pro NRF V0.54.29 • UAT

The V0.54.28 RF detector, threshold, alternate register and polling code are unchanged. The new scaler weights measured peak 75% and mean 25%, rounded up. Each point uses the preceding reference, then updates it by 1/4 of an upward difference or 1/8 of a downward difference. The effective reference floor is 32. The display level is floor(34 × envelope / (reference + envelope)). At the maximum input of 79 the result never exceeds 24. There is no hard cutoff in the scaler. A sustained tone can settle and adjacent readings can quantize to the same height.

The 72 columns keep the five-second sweep. For level L, height is 1 + floor(5L/4). The 31-row strip spans y=96..126 around y=111. Even heights extend one pixel farther down. Rows 95 and 127 stay clear. The UV-32 Classic default colors switch at 1, 13 and 21. Actual panel appearance depends on the LCD. A full change costs 2,232 pixel writes versus 1,800 previously. The renderer's stack frame grows from 80 to 96 bytes. No extra static RAM or update blocks. Image size 122880 bytes. Physical RF, LCD timing and stack margin remain unmeasured.

![Native staircase fixture, 0 through 24](levels.png)
![Simulated envelope fixture](waveform.png)

These are native lower-panel test images using mocked RF and LCD interfaces. Rebuild from the pinned .26 input using LLVM 17, readelf and OpenF8HP's kdhx module as in ../f8hp27. Run from repository root.

```
PYTHONPATH=/path/to/OpenF8HP/tools python tools/f8hp29/build.py scripts/f8hp/NRF_ONLY_Ham-Rx_V0.54.26_Experimental.kdhx scripts/f8hp/NRF_ONLY_Ham-Rx_V0.54.29_Experimental.kdhx
python tools/f8hp29/test_thumb.py
python tools/f8hp29/render_fixture.py
node --test tests/f8hp-uat.test.mjs tests/f8hp-cps.test.mjs
```

Output SHA-256 aaebcce1be9264c2d521284a78df217b847bed4944fb52acffa7af494e88e198
