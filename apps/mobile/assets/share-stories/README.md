# GAIN Story share artwork

Approved brand direction: cast-iron PR poster, cinematic gym recap, steel medallion achievement. The bundled WebP images are text-free generated artwork extracted from the approved Instagram-safe master concepts; never bake user data or sample numbers into them.

The renderer in `src/components/achievements/SharePoster.tsx` generates 1080×1920 PNGs on-device. The top and bottom safe areas keep the GAIN wordmark and footer clear of story overlays. Black/white/lime colors are independent of app appearance. PR loads respect the existing opt-in share preference; hundred-club medals use the earned training-day threshold (not a fabricated session count).
