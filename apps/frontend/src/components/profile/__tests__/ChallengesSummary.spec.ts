// @req F-PROF-01 F-GRP-04
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import router from '@/router';
import ChallengesSummary from '../ChallengesSummary.vue';

describe('ChallengesSummary', () => {
  it('counts the challenges won', () => {
    const one = mount(ChallengesSummary, { props: { won: 1 }, global: { plugins: [router] } });
    expect(one.get('.line').text()).toBe('1 challenge won');
    const none = mount(ChallengesSummary, { props: { won: 0 }, global: { plugins: [router] } });
    expect(none.get('.line').text()).toBe('No challenges won yet');
  });

  it('"See challenges" opens the groups page (#283)', () => {
    const wrapper = mount(ChallengesSummary, { props: { won: 2 }, global: { plugins: [router] } });
    const link = wrapper.get('a');
    expect(link.text()).toBe('See challenges');
    expect(link.attributes('href')).toBe('/groups');
  });
});
