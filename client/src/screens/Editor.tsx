import { Player } from '../components/Player';
import { Timeline } from '../components/Timeline';
import { Properties } from '../components/Properties';
import { EditChat } from '../components/EditChat';
import { Library } from '../components/Library';

/**
 * מסך 3 — העורך (המבנה שאושר בסעיף 4 במסמך המסירה):
 * נגן גדול · ספריית אלמנטים · Properties · טיימליין עם שכבות · Edit Chat.
 */
export function Editor() {
  return (
    <div className="editor">
      <div className="editor-main">
        <Library />
        <Player />
        <Properties />
        <EditChat />
      </div>
      <Timeline />
    </div>
  );
}
