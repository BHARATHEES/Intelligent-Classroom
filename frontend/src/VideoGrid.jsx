import { useTracks, ParticipantTile, RoomAudioRenderer, ControlBar } from '@livekit/components-react';
import { Track } from 'livekit-client';

// Shows everyone at once. A room holds at most 10 people, so no paging is needed.
export default function VideoGrid() {
  const tracks = useTracks([{ source: Track.Source.Camera, withPlaceholder: true },
    { source: Track.Source.ScreenShare, withPlaceholder: false }], { onlySubscribed: false });
  const people = tracks.filter(t => t.source === Track.Source.Camera).length;
  const columns = people <= 1 ? 1 : people <= 4 ? 2 : people <= 9 ? 3 : 5;
  return (<>
    <div className="video-grid" style={{ '--columns': columns }}>
      {tracks.map(t => <ParticipantTile key={`${t.participant.identity}-${t.source}`} trackRef={t}
        className={t.source === Track.Source.ScreenShare ? 'shared-screen' : ''} />)}
    </div>
    <div className="d-flex justify-content-center align-items-center flex-wrap">
      <ControlBar controls={{ chat: false, settings: false }} />
      <button type="button" className="lk-button" onClick={e => document.fullscreenElement
        ? document.exitFullscreen() : e.currentTarget.closest('.call-area').requestFullscreen?.()}>Full screen</button>
    </div>
    <RoomAudioRenderer />
  </>);
}
