import React, { useLayoutEffect, useRef, useState } from "react";
import { fitView, shortName } from "./regions.js";
import Icon from "./Icon";
import css from "./Explorer.module.css";

function placeLabels(rows, project, width, height, selected) {
  const labels = [];
  const tagged = rows.map(r => {
    const [ax, ay, bx, by] = r.box;
    const [x, y] = project((ax+bx)/2, (ay+by)/2);
    const [right, bottom] = project(bx, by);
    return { name: shortName(r.key), key: r.key, x, y,
      area: (right-x)*(bottom-y)*4, active: selected.indexOf(r.key) };
  });
  tagged.sort((a,b) => (b.active >= 0) - (a.active >= 0) || b.area-a.area);
  for (const tag of tagged) {
    const { x, y, name, area, active } = tag;
    const size = (active >= 0 ? 16 : 13) * name.length / 2 + 5;
    if (active < 0 && (area < 1800 || x < size || x > width-size || y < 12 || y > height-12)) continue;
    if (active < 0 && labels.some(t => Math.abs(t.x-x) < size + t.size && Math.abs(t.y-y) < (t.active >= 0 ? 55 : 25))) continue;
    labels.push({ ...tag, size });
  }
  return labels.reverse();
}

export default function DistrictMap({ regions, primary, secondary, onPick, safety, showLabels = true }) {
  const wrap = useRef(null);
  const drag = useRef(null);
  const [size, setSize] = useState([680, 540]);
  const [camera, setCamera] = useState(null);
  const [width, height] = size;
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry.contentRect;
      if (w && h) setSize([w, h]);
    });
    observer.observe(wrap.current);
    return () => observer.disconnect();
  }, []);
  const selected = [primary, secondary].filter(Boolean);
  const focus = regions.filter(r => selected.includes(r.key));
  const world = fitView(regions, width, height);
  const home = focus.length ? fitView(focus, width, height) : world;
  const { x, y, scale } = camera || home;
  const project = (px, py) => [(px-x)*scale + width/2, (py-y)*scale + height/2];
  const zoom = k => setCamera({ x, y, scale: Math.max(world.scale, Math.min(2.5, scale*k)) });
  const visible = regions.filter(({box}) => {
    const [left, top] = project(box[0], box[1]);
    const [right, bottom] = project(box[2], box[3]);
    return left < width && top < height && right > 0 && bottom > 0;
  });
  const labels = placeLabels(visible, project, width, height, selected);

  function pointerDown(e) {
    if (e.button !== 0 || !e.isPrimary) return;
    drag.current = { left: e.clientX, top: e.clientY, x, y, key: e.target.dataset.key };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function pointerMove(e) {
    if (!drag.current || !e.isPrimary) return;
    const dx = e.clientX - drag.current.left;
    const dy = e.clientY - drag.current.top;
    if (Math.hypot(dx,dy) < 5) return;
    drag.current.moved = true;
    setCamera({ x: drag.current.x-dx/scale, y: drag.current.y-dy/scale, scale });
  }
  function pointerUp(e) {
    if (!drag.current || !e.isPrimary) return;
    const { key, moved } = drag.current;
    drag.current = null;
    if (key && !moved) {
      onPick(key);
      setCamera(null);
    }
  }
  return <div className={css.map} ref={wrap}>
    <svg className={css.chart} viewBox={`0 0 ${width} ${height}`} role="img"
      aria-label={`행정구역 지도. ${selected.join(" 및 ")} 선택됨. 위쪽의 지역 선택 메뉴로도 변경할 수 있습니다.`}
      onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp}
      onPointerCancel={() => { drag.current = null; }}>
      <g transform={`translate(${width/2} ${height/2}) scale(${scale}) translate(${-x} ${-y})`}>
        {visible.map(({key, path}) => <path key={key} data-key={key} d={path}
          className={css.district} data-active={selected.indexOf(key)}
          vectorEffect="non-scaling-stroke" fillRule="evenodd"><title>{key}</title></path>)}
      </g>
      {safety && <g pointerEvents="none">
        <defs><radialGradient id="sample-heat">
          <stop offset="0%" stopColor="#ec4a51" stopOpacity=".86" />
          <stop offset="58%" stopColor="#ffab3b" stopOpacity=".62" />
          <stop offset="100%" stopColor="#ffcd45" stopOpacity="0" />
        </radialGradient></defs>
        {Array.from({ length: 12 }, (_, i) => {
          const a = i * 7.2 + safety * 2.1;
          const [cx,cy] = project(home.x + Math.cos(a)*160*(i+1), home.y+Math.sin(a)*110*(i+1));
          return <circle key={i} cx={cx} cy={cy} r={Math.min(120, scale*(340+90*(i%4)))} fill="url(#sample-heat)" />;
        })}
      </g>}
      {showLabels && <g pointerEvents="none" textAnchor="middle">
        {labels.map(({ name, key, x: px, y: py, active }) =>
          <g key={key} transform={`translate(${px} ${py})`}>
            {active >= 0 && <g transform="translate(0 -8)" className={css.marker}>
              <path d="M0 0C-3-4-15-14-15-24a15 15 0 1 1 30 0C15-14 3-4 0 0Z" fill="white"/>
              <circle cy="-24" r="6" fill={active ? "#da6525" : "#2356da"}/>
            </g>}
            <text y={active >= 0 ? 14 : 5} className={active >= 0 ? css.highlight : css.label}>{name}</text>
          </g>
        )}
      </g>}
    </svg>
    <div className={css.tools}>
      <button aria-label="선택 지역 중심으로" title="선택 지역 중심으로" onClick={() => setCamera(null)}><Icon name="focus"/></button>
      <button aria-label="지도 확대" onClick={() => zoom(1.5)}><Icon name="plus"/></button>
      <button aria-label="지도 축소" onClick={() => zoom(1/1.5)}><Icon name="minus"/></button>
    </div>
    <button className={css.nation} onClick={() => setCamera(world)}>전국 보기</button>
    {safety && <strong className={css.synthetic}>임의로 만든 분포 · 실제 범죄 자료가 아닙니다</strong>}
  </div>;
}
