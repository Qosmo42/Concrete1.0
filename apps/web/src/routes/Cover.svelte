<script lang="ts">
  let { title }: { title: string } = $props();
  const bells = $derived(title === "Jingle Bells");
</script>

{#if title === "Umbrella"}
  <svg
    class="cover"
    viewBox="0 0 400 400"
    role="img"
    aria-label="Red umbrella in a midnight rainstorm"
  >
    <defs>
      <pattern
        id="rain"
        width="54"
        height="98"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(25)"
      >
        <path
          d="M8 0v28m30 20v33M19 58v9"
          stroke="#bddbff"
          opacity=".65"
          stroke-width="1.8"
        />
        <path d="M51 9v43" stroke="#7199fe" stroke-width="3" />
      </pattern>
      <pattern id="ink" width="4" height="4" patternUnits="userSpaceOnUse"
        ><circle cx="2" cy="2" r="1" fill="#100f2b" opacity=".25" /></pattern
      >
    </defs>
    <rect width="400" height="400" fill="#2348d6" />
    <circle cx="218" cy="193" r="146" fill="#dfef94" />
    <path d="M0 294Q125 226 245 293T400 290V400H0" fill="#1a225e" />
    <path d="M0 330Q150 270 263 334T400 321V400H0" fill="#141432" />
    <rect width="400" height="400" fill="url(#rain)" />
    <g transform="rotate(-17 200 197)">
      <path
        d="M202 78V304a22 22 0 0 1-44 0"
        fill="none"
        stroke="#171635"
        stroke-width="14"
        stroke-linecap="round"
      />
      <path
        d="M202 187V304a22 22 0 0 1-44 0"
        fill="none"
        stroke="#fff2c2"
        stroke-width="6"
        stroke-linecap="round"
      />
      <path
        d="M34 207Q55 98 202 92Q339 94 371 208Q325 176 292 210Q247 181 202 210Q148 182 112 211Q75 177 34 207"
        fill="#ff6148"
        stroke="#15142c"
        stroke-linejoin="round"
        stroke-width="5"
      />
      <path
        d="M202 94Q117 112 112 207Q77 177 39 202Q61 104 202 94M202 94Q270 103 291 207Q249 181 202 207Z"
        fill="#de2942"
      />
      <path
        d="M112 207Q117 119 202 94Q271 103 292 206M202 95V207"
        fill="none"
        stroke="#15142c"
        stroke-width="3"
      />
      <path
        d="M72 151Q101 116 158 108"
        fill="none"
        stroke="#ffb283"
        stroke-width="5"
        stroke-linecap="round"
      />
    </g>
    <rect width="400" height="400" fill="url(#ink)" />
  </svg>
{:else if title === "APT."}
  <svg
    class="cover"
    viewBox="0 0 400 400"
    role="img"
    aria-label="Pink apartment tower under a crescent moon"
  >
    <rect width="400" height="400" fill="#47269d" />
    <circle cx="314" cy="82" r="54" fill="#ffdf69" />
    <circle cx="293" cy="64" r="49" fill="#47269d" />
    <path
      fill="#9271fc"
      d="M0 232h45v-50h40v-30h80v248H0M295 208h65v45h40v147H295"
    />
    <path fill="#201647" d="M0 312h57v-57h52v145H0M316 296h66v-43h18v147h-84" />
    <g stroke="#22133e" stroke-width="7" stroke-linejoin="round">
      <path stroke="#ffe191" d="M171 118V54m-17-12 17 20 19-32" />
      <path fill="#f54281" d="M78 400V121l152-44 87 52v271" />
      <path fill="#fe877e" d="M78 400V121l152-44v323" />
      <path fill="#ffbb96" d="M60 120l170-52 105 58v22L230 97 60 144Z" />
      {#each [0, 1, 2, 3] as floor (floor)}
        <g transform={"translate(103 " + (159 + floor * 61) + ") skewY(-9)"}>
          {#each [0, 1, 2] as col (col)}
            <rect
              x={col * 39}
              width="24"
              height="34"
              fill={(floor + col) % 3 ? "#ffe575" : "#504495"}
              stroke-width="5"
            />
          {/each}
        </g>
        <path
          fill={floor % 2 ? "#58f4ee" : "#262152"}
          d={`M251 ${143 + floor * 62}l41 16v34l-41-12z`}
          stroke-width="5"
        />
      {/each}
    </g>
    <path
      fill="#fffbd9"
      d="M60 22q0 34 30 35-30 2-30 35-3-33-31-35 28-1 31-35M355 147q0 26 25 28-25 1-25 29-1-28-25-29 24-2 25-28"
    />
  </svg>
{:else if title === "Call Me Maybe"}
  <svg
    class="cover"
    viewBox="0 0 400 400"
    role="img"
    aria-label="A ringing pink telephone on a turquoise sleeve"
  >
    <rect width="400" height="400" fill="#18cab4" />
    {#each [0, 1, 2, 3, 4, 5] as ring (ring)}
      <circle
        cx="200"
        cy="200"
        r={40 + ring * 42}
        fill="none"
        stroke="#63edcf"
        stroke-width="17"
      />
    {/each}
    <g
      transform="rotate(-14 200 200)"
      stroke="#191339"
      stroke-width="9"
      stroke-linejoin="round"
      stroke-linecap="round"
    >
      <path fill="#ff6396" d="M127 153h146l55 121v34H72v-34Z" />
      <path fill="#d83575" d="M72 275h256v30H72z" />
      <circle cx="200" cy="211" r="56" fill="#fff6bf" />
      <circle cx="200" cy="211" r="22" fill="#fb865f" stroke-width="6" />
      {#each Array.from({ length: 10 }, (_, i) => i) as i (i)}
        <circle
          cx="200"
          cy="171"
          r="6"
          transform={"rotate(" + i * 36 + " 200 211)"}
          stroke="none"
          fill="#231543"
        />
      {/each}
      <path
        fill="#ff90ad"
        d="M59 133Q55 64 200 64t141 69l-8 33-72-17v-30q-61-14-122 0v30l-72 17Z"
      />
      <path
        d="M67 149l70-16m126 0 70 16M45 91 26 78m43-13L55 40m291 52 26-15m-47-11 12-26"
        fill="none"
      />
    </g>
  </svg>
{:else}
  <svg
    class="cover"
    viewBox="0 0 400 400"
    role="img"
    aria-label={title + " record sleeve"}
  >
    <rect width="400" height="400" fill={bells ? "#005b52" : "#6634ce"} />
    {#each Array.from({ length: 16 }, (_, i) => i) as i (i)}<path
        d="M200 200L154 -90H246Z"
        fill={bells ? "#007869" : "#8046ef"}
        transform={"rotate(" + i * 22.5 + " 200 200)"}
      />{/each}
    <circle cx="200" cy="200" r="162" fill="#15122b" />
    {#each Array.from({ length: 11 }, (_, i) => i) as i (i)}<circle
        cx="200"
        cy="200"
        r={90 + i * 6}
        stroke="#453d59"
        fill="none"
      />{/each}
    <circle cx="200" cy="200" r="84" fill={bells ? "#ff6650" : "#ffae51"} />
    {#if bells}
      <g
        transform="rotate(-15 200 200)"
        fill="#ffeb89"
        stroke="#15122b"
        stroke-width="5"
      >
        <circle cx="200" cy="247" r="14" /><circle cx="200" cy="145" r="13" />
        <path d="M142 238C171 211 141 153 200 153S229 211 258 238Z" />
      </g>
    {:else}
      <g stroke="#171128" stroke-width="6" fill="#fff8bd">
        <path d="M156 225Q200 257 243 225Q206 291 156 225Z" />
        {#each [171, 230] as x (x)}<ellipse
            cx={x}
            cy="189"
            rx="14"
            ry="26"
          /><circle cx={x} cy="195" r="7" fill="#171128" />{/each}
      </g>
    {/if}
    <path
      fill="#f4ffae"
      d="M65 20Q68 65 110 65Q68 68 65 110Q62 68 20 65Q62 62 65 20M330 263Q334 326 397 330Q334 334 330 397Q326 334 263 330Q326 326 330 263"
    />
  </svg>
{/if}
