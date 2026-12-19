import { useState } from "react";
import { ytEmbed, ytThumb } from "../../lib/youtube";
import { Play } from "../../ui/bits";

/** 목록에서는 썸네일만, 누르면 그 자리에서 재생 (iframe은 누를 때만 생성) */
export default function YouTube({ id, start, title }: { id: string; start: number | null; title: string }) {
  const [on, setOn] = useState(false);
  return (
    <div>
      {on ? (
        <div className="yt">
          <iframe
            src={ytEmbed(id, start)}
            title={title || "유튜브 영상"}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        </div>
      ) : (
        <button className="yt" onClick={() => setOn(true)} aria-label={`${title || "영상"} 재생`}>
          <img src={ytThumb(id, "hq")} alt="" loading="lazy" />
          <span className="yt-play"><Play size={26} /></span>
        </button>
      )}
      {title && <p className="yt-title">{title}</p>}
    </div>
  );
}
