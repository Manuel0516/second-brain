import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { uploadFile, type FileUpload } from '../../lib/files'
import { Wardrobe } from './Wardrobe'
import { fetchWardrobeCalendars, wardrobeRequest, type Garment } from './api'

vi.mock('./api', () => ({
  wardrobeRequest: vi.fn(),
  fetchWardrobeCalendars: vi.fn(),
}))
vi.mock('../../lib/files', async (original) => ({
  ...(await original<typeof import('../../lib/files')>()),
  uploadFile: vi.fn(),
}))
vi.mock('../../components/AppRail', () => ({
  AppRail: () => <nav aria-label="App navigation" />,
}))
vi.mock('../../context/SettingsContext', () => ({
  useSettings: () => ({
    settings: {
      timezone: 'Europe/Stockholm',
      default_calendar_id: 'calendar-1',
    },
  }),
}))
const shirt: Garment = {
  id: 'shirt-1',
  name: 'Linen shirt',
  category: 'Tops',
  brand: 'Brand',
  size: 'M',
  color: 'Blue',
  notes: '',
  archived: false,
  photo_file_id: 'photo-1',
}

beforeEach(() => {
  vi.mocked(wardrobeRequest).mockImplementation(
    async (path, method = 'GET') => {
      if (method !== 'GET') return {}
      if (path === 'preferences')
        return { categories: ['Tops', 'Shoes'], default_calendar_id: null }
      if (path === 'garments')
        return [
          shirt,
          { ...shirt, id: 'coat-1', name: 'Old coat', archived: true },
        ]
      if (path === 'outfits')
        return [
          {
            id: 'outfit-1',
            name: 'Work look',
            notes: '',
            garment_ids: [shirt.id],
          },
        ]
      return []
    },
  )
  vi.mocked(fetchWardrobeCalendars).mockResolvedValue([
    {
      id: 'calendar-1',
      name: 'Personal',
      source: 'local',
      effective_role: 'owner',
    },
  ])
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

function open(path = '/wardrobe') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Wardrobe />
    </MemoryRouter>,
  )
}

describe('Wardrobe', () => {
  it('filters archived clothes and displays uploaded photos', async () => {
    open()
    expect(await screen.findByAltText('Linen shirt')).toHaveAttribute(
      'src',
      '/api/files/photo-1/thumbnail',
    )
    expect(screen.queryByText('Old coat')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Archived/ }))
    expect(screen.getByText('Old coat')).toBeVisible()
    expect(screen.queryByText('Linen shirt')).not.toBeInTheDocument()
  })

  it('saves garment details through the native API', async () => {
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Add garment' }))
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Running shoes' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Category' }))
    fireEvent.click(screen.getByRole('option', { name: 'Shoes' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save garment' }))
    await waitFor(() =>
      expect(wardrobeRequest).toHaveBeenCalledWith(
        'garments',
        'POST',
        expect.objectContaining({ name: 'Running shoes', category: 'Shoes' }),
      ),
    )
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Save garment' }),
      ).not.toBeInTheDocument(),
    )
  })

  it('schedules a saved outfit in the selected local calendar and timezone', async () => {
    open('/wardrobe?tab=schedule')
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Outfit' })).toHaveTextContent(
        'Work look',
      ),
    )
    fireEvent.change(screen.getByLabelText('Date'), {
      target: { value: '2026-11-07' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add to calendar' }))
    await waitFor(() =>
      expect(wardrobeRequest).toHaveBeenCalledWith('schedule', 'POST', {
        outfit_id: 'outfit-1',
        calendar_id: 'calendar-1',
        date: '2026-11-07',
        timezone: 'Europe/Stockholm',
      }),
    )
  })

  it('keeps the draft and shows an API failure when saving fails', async () => {
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Add garment' }))
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Shirt' },
    })
    vi.mocked(wardrobeRequest).mockRejectedValueOnce(
      new Error('Upload unavailable'),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Save garment' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Upload unavailable',
    )
    expect(screen.getByLabelText('Name')).toHaveValue('Shirt')
  })
})

it('filters categories and returns to all clothes', async () => {
  open()
  await screen.findByAltText('Linen shirt')
  fireEvent.click(screen.getByRole('button', { name: 'Category: Shoes' }))
  expect(screen.queryByText('Linen shirt')).not.toBeInTheDocument()
  expect(screen.getByText('No matching garments')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: /All clothes/ }))
  expect(screen.getByText('Linen shirt')).toBeVisible()
})

it('creates a custom category through the styled menu', async () => {
  open()
  fireEvent.click(await screen.findByRole('button', { name: 'Add garment' }))
  fireEvent.change(screen.getByLabelText('Name'), {
    target: { value: 'Swim shorts' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Category' }))
  fireEvent.click(screen.getByRole('option', { name: '+ New category…' }))
  fireEvent.change(screen.getByLabelText('Custom category'), {
    target: { value: 'Swimwear' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save garment' }))
  await waitFor(() =>
    expect(wardrobeRequest).toHaveBeenCalledWith(
      'garments',
      'POST',
      expect.objectContaining({ name: 'Swim shorts', category: 'Swimwear' }),
    ),
  )
})

it('uses the wardrobe default calendar ahead of the app default', async () => {
  const original = vi.mocked(wardrobeRequest).getMockImplementation()!
  vi.mocked(wardrobeRequest).mockImplementation((path, method, data) =>
    path === 'preferences'
      ? Promise.resolve({
          categories: ['Tops'],
          default_calendar_id: 'wardrobe-calendar',
        })
      : original(path, method, data),
  )
  vi.mocked(fetchWardrobeCalendars).mockResolvedValue([
    {
      id: 'calendar-1',
      name: 'Personal',
      source: 'local',
      effective_role: 'owner',
    },
    {
      id: 'wardrobe-calendar',
      name: 'Outfit plans',
      source: 'local',
      effective_role: 'owner',
    },
  ])
  open('/wardrobe?tab=schedule')
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Calendar' })).toHaveTextContent(
      'Outfit plans',
    ),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Add to calendar' }))
  await waitFor(() =>
    expect(wardrobeRequest).toHaveBeenCalledWith(
      'schedule',
      'POST',
      expect.objectContaining({ calendar_id: 'wardrobe-calendar' }),
    ),
  )
})

describe('details and outfits', () => {
  const shoes: Garment = {
    ...shirt,
    id: 'shoes-1',
    name: 'Canvas sneakers',
    category: 'Shoes',
    brand: 'Veja',
    color: 'White',
    photo_file_id: 'photo-2',
  }
  // Names sort shoes first; the category list puts tops first.
  const look = {
    id: 'outfit-1',
    name: 'Work look',
    notes: '',
    garment_ids: [shoes.id, shirt.id],
    photo_file_id: null as string | null,
  }
  function serve(outfit = look) {
    const original = vi.mocked(wardrobeRequest).getMockImplementation()!
    vi.mocked(wardrobeRequest).mockImplementation(
      async (path, method = 'GET', data) =>
        method === 'GET' && path === 'garments'
          ? [shoes, shirt]
          : method === 'GET' && path === 'outfits'
            ? [outfit]
            : original(path, method, data),
    )
  }
  const details = (name: string) =>
    screen.findByRole('button', { name: `${name} details` })

  it('shows a garment in a popup and edits it there', async () => {
    open()
    fireEvent.click(await details('Linen shirt'))
    const dialog = screen.getByRole('dialog', { name: 'Linen shirt' })
    expect(dialog).toHaveTextContent(/CategoryTopsBrandBrandSizeMColorBlue/)
    expect(dialog).not.toHaveTextContent('Notes')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(await details('Linen shirt'))
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    const form = screen.getByRole('dialog', { name: 'Edit garment' })
    fireEvent.change(within(form).getByLabelText('Name'), {
      target: { value: 'Linen overshirt' },
    })
    // Escape in the open category list keeps the popup and its changes.
    fireEvent.click(within(form).getByRole('button', { name: 'Category' }))
    fireEvent.keyDown(screen.getByRole('option', { name: 'Tops' }), {
      key: 'Escape',
    })
    expect(screen.queryByRole('option')).not.toBeInTheDocument()
    fireEvent.click(within(form).getByRole('button', { name: 'Save garment' }))
    await waitFor(() =>
      expect(wardrobeRequest).toHaveBeenCalledWith(
        'garments/shirt-1',
        'PUT',
        expect.objectContaining({ name: 'Linen overshirt' }),
      ),
    )
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
  })

  it('filters, searches and selects garments while building an outfit', async () => {
    serve()
    open('/wardrobe?tab=outfits')
    fireEvent.click(await screen.findByRole('button', { name: 'New outfit' }))
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Summer' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Shoes' }))
    expect(screen.queryByLabelText('Linen shirt')).not.toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Canvas sneakers'))
    fireEvent.click(screen.getByRole('button', { name: 'All' }))
    fireEvent.change(screen.getByLabelText('Search garments'), {
      target: { value: 'blue shirt' },
    })
    expect(screen.queryByLabelText('Canvas sneakers')).not.toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Linen shirt'))
    // Still removable while the search hides it from the picker.
    fireEvent.click(
      screen.getByRole('button', { name: 'Remove Canvas sneakers' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Save outfit' }))
    await waitFor(() =>
      expect(wardrobeRequest).toHaveBeenCalledWith('outfits', 'POST', {
        name: 'Summer',
        notes: '',
        garment_ids: [shirt.id],
        photo_file_id: null,
      }),
    )
  })

  it('shows the pieces in category order without an outfit photo', async () => {
    serve()
    open('/wardrobe?tab=outfits')
    await details('Linen shirt')
    expect(
      screen
        .getAllByRole('button', { name: / details$/ })
        .map((piece) => piece.title),
    ).toEqual(['Linen shirt', 'Canvas sneakers'])
    expect(screen.queryByAltText('Work look')).not.toBeInTheDocument()
  })

  it('uploads, shows and keeps the outfit photo', async () => {
    serve({ ...look, photo_file_id: 'look-photo' })
    vi.mocked(uploadFile).mockResolvedValue({ id: 'new-photo' } as FileUpload)
    open('/wardrobe?tab=outfits')
    expect(await screen.findByAltText('Work look')).toHaveAttribute(
      'src',
      '/api/files/look-photo/thumbnail',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.change(screen.getByLabelText('Outfit photo'), {
      target: { files: [new File(['x'], 'look.jpg', { type: 'image/jpeg' })] },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save outfit' }))
    await waitFor(() =>
      expect(wardrobeRequest).toHaveBeenCalledWith(
        'outfits/outfit-1',
        'PUT',
        expect.objectContaining({ photo_file_id: 'new-photo' }),
      ),
    )
  })
})
