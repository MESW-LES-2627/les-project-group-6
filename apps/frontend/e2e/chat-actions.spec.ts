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
async function removeMessage(id: string, groupId: string, authorId: string, bodies: string[]) {
  const client = new pg.Client({ connectionString: required('DATABASE_URL') });
  await client.connect();
  try {
    await client.query(
      `DELETE FROM group_messages
       WHERE id = $1 AND group_id = $2 AND author_id = $3 AND body = ANY($4::text[])`,
      [id, groupId, authorId, bodies],
    );
  } finally {
    await client.end();
  }
}

test('the chat edits and deletes my own message from the three-dot menu', async ({ page }) => {
  const group = fixtureGroup();
  const started = Date.now();
  const original = `E2E actions ${started}`;
  const edited = `E2E updated ${started}`;

  await page.goto(`/groups/${group.id}`);
  const me = (await apiGet<MeDto>(page, '/me'))!;

  const composer = page.getByLabel(/Message (the group|your club)/);
  await expect(composer).toBeVisible();

  let sentId: string | undefined;
  try {
    const created = page.waitForResponse(
      (r) => r.url().endsWith(`/groups/${group.id}/messages`) && r.request().method() === 'POST',
    );
    await composer.fill(original);
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    const response = await created;
    expect(response.ok()).toBe(true);
    sentId = ((await response.json()) as ChatMessageDto).id;

    // The message I just sent is the newest one, so it is the last item. A locator
    // filtered by the original text would stop matching once the edit form replaces it.
    const conversation = page.getByRole('list', { name: 'Conversation' });
    const mine = conversation.getByRole('listitem').last();
    await expect(mine).toContainText(original);

    // Hovering my message reveals the menu; it offers Edit and Delete.
    await mine.hover();
    await mine.getByRole('button', { name: 'Message actions' }).click();
    await expect(mine.getByRole('menuitem', { name: 'Edit' })).toBeVisible();
    await expect(mine.getByRole('menuitem', { name: 'Delete' })).toBeVisible();

    const patched = page.waitForResponse(
      (r) =>
        r.url().endsWith(`/groups/${group.id}/messages/${sentId}`) &&
        r.request().method() === 'PATCH',
    );
    await mine.getByRole('menuitem', { name: 'Edit' }).click();
    const editBox = mine.getByRole('textbox', { name: 'Edit message' });
    await expect(editBox).toHaveValue(original);
    await editBox.fill(edited);
    await mine.getByRole('button', { name: 'Save' }).click();
    expect((await patched).ok()).toBe(true);

    const updated = conversation.getByRole('listitem').filter({ hasText: edited });
    await expect(updated).toContainText(edited);
    await expect(updated).toContainText('edited');
    await expect(conversation.getByRole('listitem').filter({ hasText: original })).toHaveCount(0);

    // Reload: the stored text and the edited mark come back from the API.
    await page.reload();
    const stored = page.getByRole('list', { name: 'Conversation' }).getByRole('listitem').last();
    await expect(stored).toContainText(edited);
    await expect(stored).toContainText('edited');

    // Delete replaces the text with the placeholder for everyone.
    await stored.hover();
    await stored.getByRole('button', { name: 'Message actions' }).click();
    const removed = page.waitForResponse(
      (r) =>
        r.url().endsWith(`/groups/${group.id}/messages/${sentId}`) &&
        r.request().method() === 'DELETE',
    );
    await stored.getByRole('menuitem', { name: 'Delete' }).click();
    expect((await removed).ok()).toBe(true);

    const placeholder = page
      .getByRole('list', { name: 'Conversation' })
      .getByRole('listitem')
      .filter({ hasText: me.displayName })
      .filter({ hasText: 'Message deleted' });
    await expect(placeholder).toBeVisible();
    await expect(page.getByRole('list', { name: 'Conversation' })).not.toContainText(edited);
  } finally {
    if (sentId) await removeMessage(sentId, group.id, me.id, [original, edited]);
  }
});
