<div class="logo" role="img" aria-label="Bakaraoke!">
  <img src="/mic.svg" alt="" />
  <svg viewBox="0 0 312 56" aria-hidden="true">
    <g
      transform="translate(10 7) skewX(-10)"
      fill="currentColor"
      fill-rule="evenodd"
    >
      <path
        d="M0 0H16Q26 0 26 10Q26 17 21 19Q28 21 28 29Q28 40 16 40H0ZM10 8V16H13Q17 16 17 12Q17 8 13 8ZM10 23V32H14Q18 32 18 27Q18 23 14 23Z"
      />
      <path
        id="letter-a"
        d="M29 40L36 0H54L60 40H49L48 33H41L40 40ZM42 24H47L45 9Z"
      />
      <path id="letter-k" d="M62 0H73V15L81 0H93L81 19L93 40H80L73 25V40H62Z" />
      <use href="#letter-a" x="64" />
      <g fill="#fff8e7">
        <path
          d="M126 0H142Q155 0 155 13Q155 21 149 24L156 40H144L138 26H137V40H126ZM137 9V18H140Q144 18 144 13Q144 9 140 9Z"
        />
        <use href="#letter-a" x="127" />
        <path
          d="M204 -1Q219 -1 219 14V26Q219 41 204 41Q189 41 189 26V14Q189 -1 204 -1ZM204 9Q200 9 200 14V26Q200 31 204 31Q208 31 208 26V14Q208 9 204 9Z"
        />
        <use href="#letter-k" x="160" />
        <path d="M255 0H278V10H266V15H277V24H266V30H278V40H255Z" />
      </g>
      <path fill="#ffdb47" d="M284 -3H299L294 24H284ZM283 29H295V40H283Z" />
    </g>
  </svg>
</div>

<style>
  .logo {
    display: flex;
    align-items: center;
    flex: none;
    gap: 1px;
    color: #ff5899;
    white-space: nowrap;
  }
  img {
    width: 65px;
    height: 65px;
    transform: rotate(-7deg);
  }
  svg {
    width: 230px;
    overflow: visible;
    filter: drop-shadow(0 3px #763276);
    transform: rotate(-3deg);
  }
  @media (max-width: 700px) {
    img {
      width: 43px;
      height: 43px;
    }
    svg {
      width: 138px;
    }
  }
  @media (max-width: 375px) {
    svg {
      width: 106px;
    }
  }
</style>
