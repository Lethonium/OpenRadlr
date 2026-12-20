import { t } from "../i18n/i18n.js";
import { CAFE_MIN_M, STAMPS_PER_CARD, cafeCard } from "../profile/cafeCards.js";
import { formatDistanceWithUnit, formatNumber, getUnits } from "../util/format.js";
import { icon } from "./icons.js";

const progress = (card) => `${formatNumber(card.count, 0)}/${formatNumber(STAMPS_PER_CARD, 0)}`;
const unlocked = (card) => t("cafe.unlocked", { reward: t(card.reward) });

export function cafeStampLine(name, card) {
  const line = t("cafe.stamp", { name, progress: progress(card) });
  return card.unlocked ? `${line} · ${unlocked(card)}` : line;
}

export function cafeStampHint() {
  return t("cafe.hint", { distance: formatDistanceWithUnit(CAFE_MIN_M, getUnits() === "metric" ? 0 : 1) });
}

export function renderCafeCards(list, names, stamps) {
  const doc = list.ownerDocument;
  list.replaceChildren(...Array.from(names, ([id, name]) => {
    const card = cafeCard(stamps, id);
    const item = doc.createElement("li");
    item.className = "cafe-card";
    item.dataset.state = card.unlocked ? "earned" : card.count ? "visited" : "new";
    const title = doc.createElement("strong");
    title.innerHTML = icon("cafe");
    title.append(name);
    const row = doc.createElement("span");
    row.className = "cafe-stamps";
    for (let i = 0; i < STAMPS_PER_CARD; i++) {
      const stamp = doc.createElement("span");
      if (i < card.count) stamp.innerHTML = icon("cup");
      row.append(stamp);
    }
    row.append(progress(card));
    const reward = doc.createElement("small");
    reward.innerHTML = icon(card.unlocked ? "check" : "lock");
    reward.append(card.unlocked ? unlocked(card) : t(card.reward));
    item.append(title, row, reward);
    return item;
  }));
}
