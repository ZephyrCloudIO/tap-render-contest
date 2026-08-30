export const CHANNEL_RACK_ROW_HEIGHT = 30;
export const CHANNEL_RACK_OVERSCAN_ROWS = 6;
export const CHANNEL_RACK_INITIAL_VIEWPORT_HEIGHT = 600;

export interface ChannelRackVirtualWindow {
  start: number;
  end: number;
}

export function channelRackVirtualWindow(
  rowCount: number,
  scrollTop: number,
  viewportHeight: number,
  overscanRows = CHANNEL_RACK_OVERSCAN_ROWS,
): ChannelRackVirtualWindow {
  const total = Math.max(0, Math.floor(rowCount));
  if (total === 0) return { start: 0, end: 0 };

  const top = Math.max(0, Number.isFinite(scrollTop) ? scrollTop : 0);
  const height = Math.max(
    CHANNEL_RACK_ROW_HEIGHT,
    Number.isFinite(viewportHeight) ? viewportHeight : CHANNEL_RACK_INITIAL_VIEWPORT_HEIGHT,
  );
  const overscan = Math.max(0, Math.floor(overscanRows));
  const firstVisible = Math.min(total, Math.floor(top / CHANNEL_RACK_ROW_HEIGHT));
  const visibleEnd = Math.ceil((top + height) / CHANNEL_RACK_ROW_HEIGHT);
  const start = Math.max(0, firstVisible - overscan);
  return {
    start,
    end: Math.max(start, Math.min(total, visibleEnd + overscan)),
  };
}
