// @req F-READ-05
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError, type ApiGoalMetric, type ApiReadingGoal } from '@/services/api';
import ReadingGoals from '../ReadingGoals.vue';

const api = vi.hoisted(() => ({
  getReadingGoals: vi.fn<(year?: number) => Promise<ApiReadingGoal[]>>(),
  createReadingGoal:
    vi.fn<(goal: { metric: ApiGoalMetric; target: number }) => Promise<ApiReadingGoal>>(),
  updateReadingGoal: vi.fn<(id: string, change: { target: number }) => Promise<ApiReadingGoal>>(),
  deleteReadingGoal: vi.fn<(id: string) => Promise<void>>(),
}));
vi.mock('@/services/api', async (original) => ({
  ...(await original<typeof import('@/services/api')>()),
  ...api,
}));

const YEAR = new Date().getUTCFullYear();

const goal = (metric: ApiGoalMetric, target: number, progress: number): ApiReadingGoal => ({
  id: `g-${metric}`,
  year: YEAR,
  metric,
  target,
  progress,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
});

async function mountGoals(variant: 'profile' | 'home' = 'profile') {
  const wrapper = mount(ReadingGoals, { props: { variant } });
  await flushPromises();
  return wrapper;
}

const addButton = '[aria-label="Add a reading goal"]';

afterEach(() => vi.clearAllMocks());

describe('ReadingGoals (#263)', () => {
  it("loads this year's goals and shows each one's progress", async () => {
    api.getReadingGoals.mockResolvedValue([goal('minutes', 6000, 1230), goal('books', 24, 6)]);
    const wrapper = await mountGoals();

    expect(api.getReadingGoals).toHaveBeenCalledWith(YEAR);
    expect(wrapper.get('h2').text()).toBe(`Reading goals ${YEAR}`);
    const rows = wrapper.findAll('li.goal');
    // Books first, then minutes.
    expect(rows.map((r) => r.get('.goal-name').text())).toEqual(['Books', 'Minutes']);
    expect(rows[0]!.get('.goal-count').text()).toBe('6 of 24 books');
    expect(rows[1]!.get('.goal-count').text()).toBe('1,230 of 6,000 minutes');
    const bar = rows[0]!.get('progress');
    expect(bar.attributes('max')).toBe('24');
    expect(bar.attributes('value')).toBe('6');
    expect(wrapper.find('.reached').exists()).toBe(false);
  });

  it('marks a goal that is reached, keeping the bar full', async () => {
    api.getReadingGoals.mockResolvedValue([goal('books', 24, 26)]);
    const wrapper = await mountGoals();

    expect(wrapper.get('.goal-count').text()).toBe('26 of 24 books');
    expect(wrapper.get('progress').attributes('value')).toBe('24');
    expect(wrapper.get('.reached').text()).toBe('Goal reached');
  });

  it('with no goals, says so and offers the +', async () => {
    api.getReadingGoals.mockResolvedValue([]);
    const wrapper = await mountGoals();

    expect(wrapper.text()).toContain(`No goals for ${YEAR} yet.`);
    expect(wrapper.find(addButton).exists()).toBe(true);
  });

  it('keeps the + while a metric is free and hides it once both goals exist', async () => {
    api.getReadingGoals.mockResolvedValue([goal('books', 24, 0)]);
    const oneGoal = await mountGoals();
    expect(oneGoal.find(addButton).exists()).toBe(true);
    await oneGoal.get(addButton).trigger('click');
    // Only the free metric can be chosen.
    expect(oneGoal.findAll('#goal-metric option').map((o) => o.text())).toEqual(['Minutes']);

    api.getReadingGoals.mockResolvedValue([goal('books', 24, 0), goal('minutes', 6000, 0)]);
    const bothGoals = await mountGoals();
    expect(bothGoals.find(addButton).exists()).toBe(false);
  });

  it('adds a goal for this year from the + form', async () => {
    api.getReadingGoals.mockResolvedValue([]);
    api.createReadingGoal.mockResolvedValue(goal('books', 24, 3));
    const wrapper = await mountGoals();

    await wrapper.get(addButton).trigger('click');
    expect(wrapper.find(addButton).exists()).toBe(false);
    expect(wrapper.findAll('#goal-metric option').map((o) => o.text())).toEqual([
      'Books',
      'Minutes',
    ]);
    await wrapper.get('#goal-target').setValue(24);
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(api.createReadingGoal).toHaveBeenCalledWith({ metric: 'books', target: 24 });
    expect(wrapper.find('form').exists()).toBe(false);
    expect(wrapper.get('.goal-count').text()).toBe('3 of 24 books');
    // Minutes is still free, so the + comes back.
    expect(wrapper.find(addButton).exists()).toBe(true);
  });

  it('checks the target before sending', async () => {
    api.getReadingGoals.mockResolvedValue([]);
    const wrapper = await mountGoals();
    await wrapper.get(addButton).trigger('click');

    for (const value of ['', '0', '2.5', '1000001']) {
      await wrapper.get('#goal-target').setValue(value);
      await wrapper.get('form').trigger('submit');
      await flushPromises();
      expect(wrapper.get('[role="alert"]').text()).toBe(
        'Enter a whole number from 1 to 1,000,000.',
      );
    }
    expect(api.createReadingGoal).not.toHaveBeenCalled();
    expect(wrapper.get('#goal-target').attributes('aria-invalid')).toBe('true');
  });

  it("shows the server's error and keeps the form open", async () => {
    api.getReadingGoals.mockResolvedValue([]);
    api.createReadingGoal.mockRejectedValue(
      new ApiError(`You already have a books goal for ${YEAR}`, 409, 'GOAL_EXISTS'),
    );
    const wrapper = await mountGoals();
    await wrapper.get(addButton).trigger('click');
    await wrapper.get('#goal-target').setValue(10);
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(wrapper.get('[role="alert"]').text()).toBe(`You already have a books goal for ${YEAR}`);
    expect(wrapper.find('form').exists()).toBe(true);
  });

  it('cancel closes the form without saving', async () => {
    api.getReadingGoals.mockResolvedValue([]);
    const wrapper = await mountGoals();
    await wrapper.get(addButton).trigger('click');
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Cancel')!
      .trigger('click');

    expect(wrapper.find('form').exists()).toBe(false);
    expect(api.createReadingGoal).not.toHaveBeenCalled();
  });

  it('says so while loading and when the goals cannot be loaded, with no +', async () => {
    let fail: (error: Error) => void = () => {};
    api.getReadingGoals.mockReturnValue(new Promise((_resolve, reject) => (fail = reject)));
    const wrapper = mount(ReadingGoals);

    expect(wrapper.get('[role="status"]').text()).toBe('Loading your goals…');
    expect(wrapper.find(addButton).exists()).toBe(false);
    fail(new Error('Failed to load your reading goals'));
    await flushPromises();

    expect(wrapper.get('[role="alert"]').text()).toBe('Failed to load your reading goals');
    expect(wrapper.find(addButton).exists()).toBe(false);
  });

  it('edits a goal at any time, even once it is reached', async () => {
    api.getReadingGoals.mockResolvedValue([goal('books', 24, 26)]);
    api.updateReadingGoal.mockResolvedValue(goal('books', 30, 26));
    const wrapper = await mountGoals();

    await wrapper.get('[aria-label="Edit the books goal"]').trigger('click');
    const input = wrapper.get('#goal-edit-g-books');
    expect((input.element as HTMLInputElement).value).toBe('24');
    // No new goal while one is being edited.
    expect(wrapper.find(addButton).exists()).toBe(false);
    await input.setValue(30);
    await wrapper.get('.edit-form').trigger('submit');
    await flushPromises();

    expect(api.updateReadingGoal).toHaveBeenCalledWith('g-books', { target: 30 });
    expect(wrapper.find('.edit-form').exists()).toBe(false);
    expect(wrapper.get('.goal-count').text()).toBe('26 of 30 books');
    expect(wrapper.find('.reached').exists()).toBe(false);
  });

  it('checks the new target and shows a failed save in the row', async () => {
    api.getReadingGoals.mockResolvedValue([goal('books', 24, 0)]);
    api.updateReadingGoal.mockRejectedValue(new Error('Failed to save the reading goal'));
    const wrapper = await mountGoals();
    await wrapper.get('[aria-label="Edit the books goal"]').trigger('click');

    await wrapper.get('#goal-edit-g-books').setValue('0');
    await wrapper.get('.edit-form').trigger('submit');
    expect(wrapper.get('[role="alert"]').text()).toBe('Enter a whole number from 1 to 1,000,000.');
    expect(api.updateReadingGoal).not.toHaveBeenCalled();

    await wrapper.get('#goal-edit-g-books').setValue('12');
    await wrapper.get('.edit-form').trigger('submit');
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toBe('Failed to save the reading goal');
    expect(wrapper.find('.edit-form').exists()).toBe(true);

    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Cancel')!
      .trigger('click');
    expect(wrapper.find('.edit-form').exists()).toBe(false);
    expect(wrapper.get('.goal-count').text()).toBe('0 of 24 books');
  });

  it('deletes a goal, which frees its metric for a new one', async () => {
    api.getReadingGoals.mockResolvedValue([goal('books', 24, 0), goal('minutes', 6000, 0)]);
    api.deleteReadingGoal.mockResolvedValue();
    const wrapper = await mountGoals();
    expect(wrapper.find(addButton).exists()).toBe(false);

    await wrapper.get('[aria-label="Edit the minutes goal"]').trigger('click');
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Delete goal')!
      .trigger('click');
    await flushPromises();

    expect(api.deleteReadingGoal).toHaveBeenCalledWith('g-minutes');
    expect(wrapper.findAll('li.goal')).toHaveLength(1);
    expect(wrapper.find(addButton).exists()).toBe(true);
  });

  it('keeps the goal when the delete fails', async () => {
    api.getReadingGoals.mockResolvedValue([goal('books', 24, 0)]);
    api.deleteReadingGoal.mockRejectedValue(new Error('Failed to delete the reading goal'));
    const wrapper = await mountGoals();
    await wrapper.get('[aria-label="Edit the books goal"]').trigger('click');
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Delete goal')!
      .trigger('click');
    await flushPromises();

    expect(wrapper.get('[role="alert"]').text()).toBe('Failed to delete the reading goal');
    expect(wrapper.findAll('li.goal')).toHaveLength(1);
  });

  describe('on Home', () => {
    afterEach(() => vi.useRealTimers());

    it('titles the goals and sums up what is left, on schedule or not', async () => {
      // Halfway through the year (UTC).
      vi.useFakeTimers({ toFake: ['Date'], now: new Date(Date.UTC(YEAR, 6, 2, 12)) });
      api.getReadingGoals.mockResolvedValue([goal('books', 24, 18), goal('minutes', 6000, 1000)]);
      const behind = await mountGoals('home');
      expect(behind.get('h2').text()).toBe(`Your ${YEAR} goals`);
      expect(behind.get('.summary').text()).toBe('6 books and 5,000 minutes to go.');
      expect(behind.text()).toContain('75%');

      api.getReadingGoals.mockResolvedValue([goal('books', 24, 18), goal('minutes', 6000, 3500)]);
      const ahead = await mountGoals('home');
      expect(ahead.get('.summary').text()).toBe('On schedule · 6 books and 2,500 minutes to go.');
    });

    it('leaves reached goals out of the summary', async () => {
      api.getReadingGoals.mockResolvedValue([goal('books', 24, 30), goal('minutes', 6000, 10)]);
      const one = await mountGoals('home');
      expect(one.get('.summary').text()).toMatch(/5,990 minutes to go\.$/);

      api.getReadingGoals.mockResolvedValue([goal('books', 24, 30)]);
      const all = await mountGoals('home');
      expect(all.get('.summary').text()).toBe('Every goal reached. Raise one if you want more.');
    });

    it('has no summary without goals', async () => {
      api.getReadingGoals.mockResolvedValue([]);
      const wrapper = await mountGoals('home');
      expect(wrapper.find('.summary').exists()).toBe(false);
    });
  });
});
