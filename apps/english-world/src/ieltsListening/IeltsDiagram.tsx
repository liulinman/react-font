import { useLayoutEffect, useRef, useState } from "react";
import type { Group } from "./types";

type Plan = NonNullable<Group["map"]>;

function Landmark({ label, x, y }: Plan["landmarks"][number]) {
  if (label.toLowerCase() === "north") {
    return (
      <g transform={`translate(${x} ${y})`}>
        <title>{label}</title>
        <text y="-1" fontSize="3" fontWeight="bold">
          N
        </text>
        <path d="M0 6V0 M-1.2 2L0 0L1.2 2" fill="none" stroke="currentColor" strokeWidth=".38" />
      </g>
    );
  }

  // Labels on the left edge have less room before the first column of markers.
  const lines: string[] = [];
  for (const word of label.split(/\s+/)) {
    const previous = lines.at(-1);
    if (previous && previous.length + word.length < (x <= 10 ? 10 : 13)) {
      lines[lines.length - 1] += " " + word;
    } else lines.push(word);
  }
  const gap = x <= 10 ? 8 : 5;
  const below = y + gap + (lines.length - 1) * 4 <= 104;
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="-.85" y="-.85" width="1.7" height="1.7" />
      {lines.map((line, i) => (
        <text
          key={i}
          y={(below ? gap : -2 - (lines.length - 1) * 4) + i * 4}
          fontSize="3.6"
          stroke="white"
          strokeWidth=".7"
          paintOrder="stroke"
          textLength={line.length > 11 ? 17 : undefined}
          lengthAdjust="spacingAndGlyphs"
        >
          {line}
        </text>
      ))}
    </g>
  );
}

type DiagramProps = {
  title: string;
  map: Plan;
  review?: { correct: string; incorrect?: string };
};

export function IeltsDiagram({ title, map, review }: DiagramProps) {
  const [zoom, setZoom] = useState(1);
  const viewport = useRef<HTMLDivElement>(null);
  const target = review?.correct;
  // In review, bring the highlighted marker into the zoomed viewport without
  // moving the surrounding page or changing the learner's chosen zoom.
  useLayoutEffect(() => {
    const container = viewport.current;
    if (!container || !target || zoom === 1) return;
    const node = Array.from(container.querySelectorAll("[data-map-node]"))
      .find((element) => element.getAttribute("data-map-node") === target);
    if (!node) return;
    const marker = node.getBoundingClientRect();
    const bounds = container.getBoundingClientRect();
    container.scrollLeft += marker.left - bounds.left + (marker.width - container.clientWidth) / 2;
    container.scrollTop += marker.top - bounds.top + (marker.height - container.clientHeight) / 2;
  }, [target, zoom]);

  // Give each column of the orthogonal plans more room for place names.
  // Use the same projection for all features, leaving diagonal plans intact.
  const scaleX =
    map.paths.length && map.paths.every(({ from, to }) => from.x === to.x || from.y === to.y) ? 1.4 : 1;
  const roads = map.paths
    .map(({ from, to }) => `M${from.x * scaleX} ${from.y}L${to.x * scaleX} ${to.y}`)
    .join(" ");

  function reset() {
    setZoom(1);
    if (viewport.current) {
      viewport.current.scrollTop = 0;
      viewport.current.scrollLeft = 0;
    }
  }

  return (
    <div className="ielts-diagram">
      <div className="ielts-map-tools">
        <h4>{title}</h4>
        <div>
          <button
            type="button"
            aria-label="缩小地图"
            title="缩小地图"
            disabled={zoom <= 1}
            onClick={() => setZoom(zoom - 0.25)}
          >
            −
          </button>
          <button type="button" aria-label="复位" title="复位" onClick={reset}>
            {zoom * 100}%
          </button>
          <button
            type="button"
            aria-label="放大地图"
            title="放大地图"
            disabled={zoom >= 2}
            onClick={() => setZoom(zoom + 0.25)}
          >
            +
          </button>
        </div>
      </div>
      <div className="ielts-map-scroll" ref={viewport} tabIndex={zoom > 1 ? 0 : undefined}>
        <svg
          role="img"
          aria-label={`${title} 地图`}
          viewBox={`-9 -2 ${100 * scaleX + 19} 108`}
          textAnchor="middle"
          style={{ width: `${zoom * 100}%`, height: `${zoom * 100}%` }}
        >
          <g fill="none" strokeLinecap="round">
            <path d={roads} stroke="currentColor" strokeWidth="3.6" />
            <path d={roads} stroke="white" strokeWidth="2.85" />
          </g>
          {map.landmarks.map((landmark, i) => (
            <Landmark key={i} {...landmark} x={landmark.x * scaleX} />
          ))}
          {map.nodes.map(({ id, x, y }) => (
            <g
              key={id}
              data-map-node={id}
              data-review={review?.correct === id ? "correct" : review?.incorrect === id ? "incorrect" : undefined}
              transform={`translate(${x * scaleX} ${y})`}
            >
              <rect
                x="-3.5"
                y="-3.5"
                width="7"
                height="7"
                fill="white"
                stroke="currentColor"
                strokeWidth=".44"
              />
              <text
                y="1.45"
                fontWeight="bold"
                fontSize="4.1"
                textLength={id.length > 2 ? 6 : undefined}
                lengthAdjust="spacingAndGlyphs"
              >
                {id}
              </text>
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}
