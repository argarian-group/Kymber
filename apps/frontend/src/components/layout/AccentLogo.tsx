import { useId } from "react";

export function AccentLogo({ className }: { className: string }) {
  const id = `logo${useId().replace(/[^a-z0-9]/gi, "")}`;
  const stops = [
    ["var(--color-seafoam)", "var(--color-jade)", "var(--color-pine)"],
    ["var(--color-pine)", "var(--color-jade)", "var(--color-seafoam)"],
    ["var(--color-jade)", "var(--color-jade)", "var(--color-seafoam)"],
  ];
  const lines = [
    [462.277, 628.256, 1027.321, 849.671],
    [898.466, 1592.925, 1282.78, 933.578],
    [519.745, 1508.558, 1457.467, 517.825],
  ];
  const paths = [
    "M450.56 793.921 C450.56 738.332 468.114 698.835 519.314 672.504 L785.554 543.772 C817.737 529.144 841.143 545.235 841.143 577.418 L841.143 1045.532 L452.023 1437.578 Z",
    "M820.114 1268.171 L1019.063 1089.702 C1074.651 1063.371 1130.24 1080.925 1174.125 1118.959 L1580.8 1513.931 C1624.685 1551.965 1598.354 1592.925 1560.32 1592.925 L1197.531 1592.925 C1156.571 1592.925 1133.165 1572.445 1098.057 1540.262 Z",
    "M453.486 1296.091 L1117.623 617.326 C1161.509 567.589 1205.394 538.331 1272.686 538.331 L1565.257 538.331 C1603.291 538.331 1614.994 564.663 1591.589 590.994 L599.771 1562.331 C538.331 1623.771 450.56 1585.737 450.56 1509.669 Z",
  ];

  return (
    <svg className={className} viewBox="0 0 2048 2048" width="40" height="40" aria-hidden="true">
      <defs>
        {lines.map(([x1, y1, x2, y2], index) => (
          <linearGradient id={`${id}${index}`} x1={x1} y1={y1} x2={x2} y2={y2} gradientUnits="userSpaceOnUse" key={index}>
            {stops[index].map((color, stop) => (
              <stop offset={stop / 2} style={{ stopColor: color }} key={stop} />
            ))}
          </linearGradient>
        ))}
      </defs>
      {paths.map((d, index) => (
        <path d={d} fill={`url(#${id}${index})`} key={index} />
      ))}
    </svg>
  );
}
