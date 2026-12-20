// The seal is decorative. Only the server's closed trade status allows it to appear.
function Finish({ id, colors }: { id: string; colors: string[] }) {
  return (
    <linearGradient id={id} x1="0" x2=".85" y1="0" y2="1">
      {colors.map((color, i) => (
        <stop key={i} offset={i / (colors.length - 1)} stopColor={color} />
      ))}
    </linearGradient>
  );
}
export function ClosureSeal() {
  return (
    <svg className="rv-coin" viewBox="0 0 200 200" aria-hidden="true">
      <defs>
        <Finish id="rv-gold" colors={["#895525", "#fff1ba", "#c88a38", "#ffe9ac", "#a76822", "#f9d684"]} />
        <Finish id="rv-mat" colors={["#fbe2a9", "#e7b760", "#fff4cb", "#be8235"]} />
        <path id="rv-round" d="M29 101a71 71 0 1 1 142 0" />
        <path id="rv-below" d="M17 100a83 83 0 0 0 166 0" />
      </defs>
      <circle cx="100" cy="103" r="95" fill="#7b4a17" />
      <circle cx="100" cy="100" r="94" fill="url(#rv-mat)" stroke="url(#rv-gold)" strokeWidth="6" />
      <g stroke="#89531b" fill="none">
        <circle cx="100" cy="100" r="88" strokeWidth="2" />
        <circle cx="100" cy="100" r="92" strokeDasharray="1 2" strokeWidth="4" />
        {Array.from({ length: 28 }, (_, i) => (
          <ellipse
            key={i}
            cx="100"
            cy="100"
            rx="50"
            ry="64"
            transform={`rotate(${i * 6.43} 100 100)`}
            opacity=".45"
            strokeWidth=".8"
          />
        ))}
      </g>
      <g fill="#674114" fontSize="14" letterSpacing="2.2" fontWeight="850" textAnchor="middle">
        <text>
          <textPath href="#rv-round" startOffset="50%">
            CORRIDOR ONE X
          </textPath>
        </text>
        <text>
          <textPath href="#rv-below" startOffset="50%">
            TRADE CLOSED
          </textPath>
        </text>
        <circle cx="24" cy="102" r="3" />
        <circle cx="176" cy="102" r="3" />
      </g>
      <path
        d="M72 102l19 18 38-42"
        fill="none"
        stroke="#fff0bd"
        strokeWidth="12"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <path
        d="M72 100l19 18 38-42"
        fill="none"
        stroke="#82521c"
        strokeWidth="11"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
export function PrivacyMark() {
  const outline = "M100 9 Q143 33 178 35V86Q178 149 100 191Q22 149 22 86V35Q57 33 100 9Z";
  return (
    <svg className="rv-shield" viewBox="0 0 200 200" aria-hidden="true">
      <defs>
        <Finish
          id="rv-silver"
          colors={["#73797c", "#fdfefd", "#9c9f9c", "#fafbf5", "#656868", "#d0d4d5", "#f8f8ed", "#515657"]}
        />
        <Finish id="rv-inlay" colors={["#171b19", "#454b49", "#131615", "#252b27"]} />
        <Finish id="rv-shine" colors={["#ffffff00", "#ffffff00", "#ffffff8a", "#ffffff00", "#ffffff00"]} />
        <pattern id="rv-lathe" width="4" height="2" patternUnits="userSpaceOnUse">
          <path stroke="#000" d="M0 0h4" opacity=".17" />
        </pattern>
        <clipPath id="rv-sil">
          <path d={outline} />
        </clipPath>
      </defs>
      <path d={outline} fill="url(#rv-silver)" stroke="#61645c" strokeWidth="3" />
      <path d={outline} fill="url(#rv-lathe)" />
      <path
        d={outline}
        fill="url(#rv-inlay)"
        transform="translate(12 12) scale(.88)"
        stroke="url(#rv-silver)"
        strokeWidth="5"
      />
      <path d="M100 26V174Q164 136 164 87V46Q132 41 100 26" fill="#fff" opacity=".06" />
      <path
        className="rv-shackle"
        d="M79 97V79a21 21 0 1 1 42 0v18"
        stroke="url(#rv-silver)"
        strokeWidth="10"
        fill="none"
      />
      <rect x="67" y="88" width="66" height="48" rx="9" fill="url(#rv-silver)" stroke="#fff9" />
      <rect x="67" y="88" width="66" height="48" rx="9" fill="url(#rv-lathe)" />
      <path fill="#292d24" d="M96 113a7 7 0 1 1 8 0l2 11h-12Z" />
      <g clipPath="url(#rv-sil)">
        <rect className="rv-shine" width="200" height="200" fill="url(#rv-shine)" />
      </g>
    </svg>
  );
}
