import { expect, test, uiSignUp, uniqueEmail } from './helpers'

// A note written in the UI's rich text editor survives save + reload intact.
test('a note with a heading, a list and a link is written, saved and shown after reload', async ({
  page,
}) => {
  await uiSignUp(page, uniqueEmail('richtext'))

  const title = `rich note ${Date.now()}`
  await page.getByLabel('Title').fill(title)

  const editor = page.getByRole('textbox', { name: 'Body' })
  const toolbar = page.getByRole('toolbar', { name: 'Body formatting' })
  // A toolbar button hands focus back to the editor a frame later; type only once it has it.
  const tool = async (name: string) => {
    await toolbar.getByRole('button', { name }).click()
    await expect(editor).toBeFocused()
  }
  await editor.click()
  await tool('Heading 2')
  await page.keyboard.type('Plan')
  await page.keyboard.press('Enter')
  await tool('Bulleted list')
  await page.keyboard.type('first')
  await page.keyboard.press('Enter')
  await page.keyboard.type('second')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter') // leave the list
  await toolbar.getByRole('button', { name: 'Link' }).click()
  await page.getByLabel('Link address').fill('https://example.com/docs')
  await page.getByRole('button', { name: 'Apply' }).click()

  await page.getByRole('button', { name: 'Add note' }).click()
  await expect(editor).toHaveText('') // a saved note clears the editor
  await page.getByText(title).click()
  await expect(page.getByTestId('note-title')).toHaveText(title)
  await page.reload()

  const body = page.getByTestId('note-rich-text')
  await expect(body.getByRole('heading', { level: 2, name: 'Plan' })).toBeVisible()
  await expect(body.getByRole('listitem')).toHaveText(['first', 'second'])
  await expect(body.getByRole('link', { name: 'https://example.com/docs' })).toHaveAttribute(
    'href',
    'https://example.com/docs'
  )
})
