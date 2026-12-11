// Unit tests for the history query builder (assignment 2.3 state recovery).
import { buildHistoryQuery } from './history-query.js';

describe('buildHistoryQuery', () => {
  it('recovery: everything after lastMessageId, ascending, no limit', () => {
    expect(buildHistoryQuery('general', 41)).toEqual({
      filter: { room: 'general', id: { $gt: 41 } },
      sort: 1,
      limit: undefined,
      reverse: false,
    });
  });

  it('after + limit (REST): ascending with the limit', () => {
    expect(buildHistoryQuery('general', 0, 20)).toMatchObject({ filter: { room: 'general', id: { $gt: 0 } }, sort: 1, limit: 20 });
  });

  it('no cursor: newest 50 fetched descending, then reversed', () => {
    expect(buildHistoryQuery('help')).toEqual({ filter: { room: 'help' }, sort: -1, limit: 50, reverse: true });
  });

  it('no cursor with a custom limit', () => {
    expect(buildHistoryQuery('help', undefined, 10).limit).toBe(10);
  });
});
