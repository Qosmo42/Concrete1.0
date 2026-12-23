<script setup lang="ts">
// Angles and droplet radii from LunivoMark in the mobile client.
const rays = [
  [-92, 100, 26, 13],
  [-48, 74, 23, 10],
  [-10, 95, 25, 12],
  [30, 66, 22, 9.5],
  [66, 97, 25, 12],
  [108, 72, 23, 10],
  [146, 93, 25, 11.5],
  [186, 68, 22, 9.5],
  [224, 90, 24, 11.5],
] as const;
const shape = useId();
</script>
<template>
  <span class="wordmark"
    >Lunivo<svg viewBox="-112 -112 224 224" aria-hidden="true">
      <defs>
        <clipPath :id="shape">
          <circle r="24" />
          <circle cx="86" cy="-66" r="7.5" />
          <circle cx="-90" cy="46" r="6" />
          <path
            v-for="[angle, extent, base, drop] in rays"
            :key="angle"
            :transform="'rotate(' + angle + ')'"
            :d="
              [
                'M0',
                -base / 2,
                'L',
                extent - drop * 1.78,
                -drop * 0.62,
                'A',
                drop,
                drop,
                0,
                1,
                1,
                extent - drop * 1.78,
                drop * 0.62,
                'L0',
                base / 2,
                'Z',
              ].join(' ')
            "
          />
        </clipPath>
      </defs>
      <foreignObject
        x="-112"
        y="-112"
        width="224"
        height="224"
        :clip-path="'url(#' + shape + ')'"
        ><div class="splash"
      /></foreignObject></svg
  ></span>
</template>
<style scoped>
.wordmark {
  display: inline-flex;
  align-items: center;
  font: 900 42px/1 var(--display);
  text-transform: uppercase;
  letter-spacing: 0.02em;
}
.wordmark svg {
  width: 0.88em;
  height: 0.88em;
  margin: -0.25em 0 0 0.08em;
}
.splash {
  width: 100%;
  height: 100%;
  background: conic-gradient(
    from 90deg,
    #ff5fa8,
    #ffb547,
    #a6e05a,
    #3cc8f0,
    #8f6bff,
    #ff5fa8
  );
}
</style>
