// @req F-READ-05
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError, type ApiGoalMetric, type ApiReadingGoal } from '@/services/api';
import ReadingGoals from '../ReadingGoals.vue';

const api = vi.hoisted(() => ({
  getReadingGoals: vi.fn<(year?: number) => Promise<ApiReadingGoal[]>>(),
  createReadingGoal:
    vi.fn<
      (goal: { metric: ApiGoalMetric; target: number; year?: number }) => Promise<ApiReadingGoal>
    >(),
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

async function mountGoals() {
  const wrapper = mount(ReadingGoals);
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

    expect(api.createReadingGoal).toHaveBeenCalledWith({ metric: 'books', target: 24, year: YEAR });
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
});
