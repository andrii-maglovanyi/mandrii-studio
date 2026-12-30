import type { StudioPostSummary } from '@mandrii/api-client';
import { describe, expect, it } from 'vitest';
import type { ListQuery } from './query.ts';
import { headerViews, rowView, sortChoiceViews } from './rows.ts';

const now = new Date('2026-12-30T09:40:00.000Z');
const defaults: ListQuery = { sort: 'date', order: 'desc' };

function post(fields: Partial<StudioPostSummary>): StudioPostSummary {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    title: 'Hello',
    slug: 'hello',
    status: 'draft',
    publishedAt: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-30T07:40:00.000Z',
    tags: [],
    ...fields,
  };
}

describe('rowView dates', () => {
  it('shows a draft by its update, labelled Updated', () => {
    const row = rowView(post({}), defaults, now);

    expect(row.date).toEqual({ label: 'Updated', text: '2 hours ago', exact: '30 Dec 2026, 07:40', iso: '2026-12-30T07:40:00.000Z' });
  });

  it('shows a published post by its publication, with no label, after a later edit, also sorted by title', () => {
    const published = post({ status: 'published', publishedAt: '2026-12-27T09:00:00.000Z', updatedAt: '2026-12-30T08:40:00.000Z' });

    for (const query of [defaults, { sort: 'title', order: 'asc' } as const]) {
      expect(rowView(published, query, now).date).toEqual({
        label: null,
        text: '3 days ago',
        exact: '27 Dec 2026, 09:00',
        iso: '2026-12-27T09:00:00.000Z',
      });
    }
  });

  it('gives no creation date', () => {
    expect(rowView(post({}), defaults, now)).not.toHaveProperty('created');
  });
});

describe('rowView sheet publication line', () => {
  it('is Published for a published post', () => {
    const row = rowView(post({ status: 'published', publishedAt: '2026-12-20T09:00:00.000Z' }), defaults, now);

    expect(row.published).toEqual({ label: 'Published', exact: '20 Dec 2026, 09:00' });
  });

  it('is First published for a draft that was once published', () => {
    const row = rowView(post({ status: 'draft', publishedAt: '2026-12-14T08:30:00.000Z' }), defaults, now);

    expect(row.published).toEqual({ label: 'First published', exact: '14 Dec 2026, 08:30' });
  });

  it('is absent for a draft never published', () => {
    expect(rowView(post({}), defaults, now).published).toBeNull();
  });
});

describe('rowView untitled names', () => {
  it('names an untitled draft that was once published by its creation date', () => {
    const row = rowView(post({ title: null, publishedAt: '2027-01-05T09:00:00.000Z', createdAt: '2027-01-01T09:00:00.000Z' }), defaults, now);

    expect(row.untitled?.text).toBe('1 January 2027');
    expect(row.actionsLabel).toBe('Actions for the post from 1 January 2027');
    expect(row.name).toBe('the post from 1 January 2027');
  });
});

describe('headerViews', () => {
  it('has Title and Date only, with Date sorted newest first by default', () => {
    const headers = headerViews(defaults);

    expect(Object.keys(headers).toSorted((a, b) => a.localeCompare(b))).toEqual(['date', 'title']);
    expect(headers.date).toEqual({ href: '/?order=asc', sorted: 'desc' });
    expect(headers.title).toEqual({ href: '/?sort=title&order=asc', sorted: null });
  });
});

describe('sortChoiceViews', () => {
  it('lists the four choices in order, with short labels, arrows and links', () => {
    const choices = sortChoiceViews({ sort: 'title', order: 'desc' });

    expect(choices).toEqual([
      { label: 'Date, newest first', short: 'Date', arrow: 'down', href: '/', current: false },
      { label: 'Date, oldest first', short: 'Date', arrow: 'up', href: '/?order=asc', current: false },
      { label: 'Title, A to Z', short: 'Title A–Z', arrow: null, href: '/?sort=title&order=asc', current: false },
      { label: 'Title, Z to A', short: 'Title Z–A', arrow: null, href: '/?sort=title', current: true },
    ]);
  });
});

describe('rowView toggled: the row as it reads once a publish or unpublish succeeds', () => {
  it('for a draft, is published just now, unlabelled, named by today when untitled', () => {
    const toggled = rowView(post({ title: null }), defaults, now).toggled;

    expect(toggled.status).toBe('published');
    expect(toggled.date).toMatchObject({ label: null, text: 'just now', iso: now.toISOString() });
    expect(toggled.published).toEqual({ label: 'Published', exact: '30 Dec 2026, 09:40' });
    expect(toggled.untitled?.text).toBe('30 December 2026');
    expect(toggled.actionsLabel).toBe('Actions for the post from 30 December 2026');
  });

  it('for a draft published before, keeps its first publication', () => {
    const toggled = rowView(post({ publishedAt: '2026-12-14T08:30:00.000Z' }), defaults, now).toggled;

    expect(toggled.date).toMatchObject({ label: null, iso: '2026-12-14T08:30:00.000Z' });
  });

  it('for a published post, is a draft updated just now, named by its creation day when untitled', () => {
    const published = post({ title: null, status: 'published', publishedAt: '2026-12-27T09:00:00.000Z' });
    const toggled = rowView(published, defaults, now).toggled;

    expect(toggled.status).toBe('draft');
    expect(toggled.date).toMatchObject({ label: 'Updated', text: 'just now' });
    expect(toggled.published).toEqual({ label: 'First published', exact: '27 Dec 2026, 09:00' });
    expect(toggled.untitled?.text).toBe('1 December 2026');
    expect(toggled.viewHref).toBeNull();
  });
});
