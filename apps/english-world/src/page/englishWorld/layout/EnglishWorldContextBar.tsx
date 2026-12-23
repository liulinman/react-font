import { ListeningTaskCenter } from "@/ieltsListening/ListeningTaskCenter";
import { brand } from "@/brand";
import {
  formatEnglishWorldDate,
  getEnglishWorldSectionLabel,
} from "./englishWorldContext";
import { EnglishUserMenu } from "./EnglishUserMenu";
import { NotificationBell } from "@/notifications/NotificationBell";

type EnglishWorldContextBarProps = {
  activeKey: string;
  now?: Date;
};

export function EnglishWorldContextBar({
  activeKey,
  now = new Date(),
}: EnglishWorldContextBarProps) {
  return (
    <header className="english-world-context-bar">
      <div className="english-world-context-path">
        <span>{brand.name}</span>
        <span aria-hidden="true">/</span>
        <strong>{getEnglishWorldSectionLabel(activeKey)}</strong>
      </div>
      <div className="english-world-context-actions">
        <time className="english-world-context-date" dateTime={now.toISOString()}>
          {formatEnglishWorldDate(now)}
        </time>
        <ListeningTaskCenter />
        <NotificationBell />
        <EnglishUserMenu />
      </div>
    </header>
  );
}
