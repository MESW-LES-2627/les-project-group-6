// @req F-GRP-02
import { expect, test } from '@playwright/test';
import pg from 'pg';
import { apiGet } from './api';
import { fixtureGroup, required } from './env';

interface MeDto {
  id: string;
  displayName: string;
}

interface ChatMessageDto {
  id: string;
  body: string | null;
}

/**
 * Hard-deletes the message this test sent. The API only soft-deletes, which would leave
 * a "Message deleted" placeholder in the group on every run.
 */
async function removeMessage(id: string, groupId: string, authorId: string, body: string) {
  const client = new pg.Client({ connectionString: required('DATABASE_URL') });
  await client.connect();
  try {
    await client.query(
      'DELETE FROM group_messages WHERE id = $1 AND group_id = $2 AND author_id = $3 AND body = $4',
      [id, groupId, authorId, body],
    );
  } finally {
    await client.end();
  }
}

test('the chat shows the sender name and marks my own messages', async ({ page }) => {
  const group = fixtureGroup();
  const text = `E2E sender ${Date.now()}`;

  await page.goto(`/groups/${group.id}`);
  const me = (await apiGet<MeDto>(page, '/me'))!;

  const composer = page.getByLabel(/Message (the group|your club)/);
  await expect(composer).toBeVisible();

  let sentId: string | undefined;
  try {
    const created = page.waitForResponse(
      (r) => r.url().endsWith(`/groups/${group.id}/messages`) && r.request().method() === 'POST',
    );
    await composer.fill(text);
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    const response = await created;
    expect(response.ok()).toBe(true);
    sentId = ((await response.json()) as ChatMessageDto).id;

    const conversation = page.getByRole('list', { name: 'Conversation' });
    const mine = conversation.getByRole('listitem').filter({ hasText: text });
    await expect(mine).toContainText(me.displayName);
    await expect(mine.getByText('You', { exact: true })).toBeVisible();

    // Reload: the history comes from the API and keeps the name and the mark.
    await page.reload();
    const stored = page
      .getByRole('list', { name: 'Conversation' })
      .getByRole('listitem')
      .filter({ hasText: text });
    await expect(stored).toContainText(me.displayName);
    await expect(stored.getByText('You', { exact: true })).toBeVisible();
  } finally {
    if (sentId) await removeMessage(sentId, group.id, me.id, text);
  }
});
