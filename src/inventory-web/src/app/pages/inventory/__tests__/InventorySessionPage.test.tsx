import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { useEffect, useLayoutEffect } from 'react'
import { MemoryRouter } from 'react-router-dom'
import * as ReactRouterDom from 'react-router-dom'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as inventoryApi from '../../../api/inventoryApi'
import { InventoryProvider, useInventory, type InventoryContextValue } from '../../../contexts/InventoryContext'
import { CountType } from '../../../types/inventory'
import type { InventoryItem, Location, Product } from '../../../types/inventory'
import { InventorySessionPage, aggregateItemsForCompletion } from '../InventorySessionPage'

import { ShopProvider, useShop } from '@/state/ShopContext'
import type { Shop } from '@/types/shop'
import type { ShopUser } from '@/types/user'

const getConflictZoneDetailMock = vi.spyOn(inventoryApi, 'getConflictZoneDetail')
const fetchProductByEanMock = vi.spyOn(inventoryApi, 'fetchProductByEan')
const completeInventoryRunMock = vi.spyOn(inventoryApi, 'completeInventoryRun')
const startInventoryRunMock = vi.spyOn(inventoryApi, 'startInventoryRun')
const shopMock: Shop = { id: 'shop-test', name: 'Boutique test', kind: 'boutique' }

const inventoryControls: Partial<Pick<InventoryContextValue, 'setCountType' | 'initializeItems'>> = {}

afterAll(() => {
  getConflictZoneDetailMock.mockRestore()
  fetchProductByEanMock.mockRestore()
  completeInventoryRunMock.mockRestore()
  startInventoryRunMock.mockRestore()
})

afterEach(() => {
  cleanup()
  // Isole chaque test du brouillon de comptage persisté par InventoryProvider.
  localStorage.clear()
})

const owner: ShopUser = {
  id: 'user-test',
  shopId: shopMock.id,
  login: 'user.test',
  displayName: 'Utilisateur Test',
  isAdmin: false,
  disabled: false,
}

const baseLocation: Location = {
  id: 'location-test',
  code: 'Z01',
  label: 'Zone test',
  disabled: false,
  isBusy: false,
  busyBy: null,
  activeRunId: null,
  activeCountType: null,
  activeStartedAtUtc: null,
  countStatuses: [
    {
      countType: 1,
      status: 'completed',
      runId: 'run-c1',
      ownerDisplayName: 'Utilisateur 1',
      ownerUserId: 'user-c1',
      startedAtUtc: null,
      completedAtUtc: null,
    },
    {
      countType: 2,
      status: 'completed',
      runId: 'run-c2',
      ownerDisplayName: 'Utilisateur 2',
      ownerUserId: 'user-c2',
      startedAtUtc: null,
      completedAtUtc: null,
    },
    {
      countType: 3,
      status: 'not_started',
      runId: null,
      ownerDisplayName: null,
      ownerUserId: null,
      startedAtUtc: null,
      completedAtUtc: null,
    },
  ],
}

const InventoryStateInitializer = ({
  children,
  location,
  countType,
}: {
  children: ReactNode
  location: Location
  countType: CountType
}) => {
  const { setSelectedUser, setLocation, setCountType, clearSession, initializeItems } = useInventory()
  useLayoutEffect(() => {
    clearSession()
    setSelectedUser(owner)
    setLocation(location)
    setCountType(countType)
  }, [clearSession, countType, location, setCountType, setLocation, setSelectedUser])

  useEffect(() => {
    setCountType(countType)
  }, [countType, setCountType])

  useEffect(() => {
    inventoryControls.setCountType = setCountType
    inventoryControls.initializeItems = initializeItems
    return () => {
      inventoryControls.setCountType = undefined
      inventoryControls.initializeItems = undefined
    }
  }, [initializeItems, setCountType])

  return <>{children}</>
}

const ShopInitializer = ({ shop }: { shop: Shop }) => {
  const { setShop } = useShop()

  useEffect(() => {
    setShop(shop)
  }, [setShop, shop])

  return null
}

const LocationObserver = () => {
  const location = ReactRouterDom.useLocation()
  return <span data-testid="current-path">{location.pathname}</span>
}

const renderSessionPage = (countType: CountType) => {
  localStorage.setItem('cb.shop', JSON.stringify(shopMock))
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/inventory/session' }]}>
      <ShopProvider>
        <ShopInitializer shop={shopMock} />
        <InventoryProvider>
          <InventoryStateInitializer location={baseLocation} countType={countType}>
            <InventorySessionPage />
          </InventoryStateInitializer>
        </InventoryProvider>
      </ShopProvider>
      <LocationObserver />
    </MemoryRouter>,
  )
}

describe('InventorySessionPage - conflits', () => {
  beforeEach(() => {
    fetchProductByEanMock.mockReset()
    getConflictZoneDetailMock.mockReset()
    completeInventoryRunMock.mockReset()
    getConflictZoneDetailMock.mockResolvedValue({
      locationId: baseLocation.id,
      locationCode: baseLocation.code,
      locationLabel: baseLocation.label,
      items: [],
    })
  })

  it('affiche un résumé des écarts pour un troisième comptage', async () => {
    renderSessionPage(CountType.Count3)

    expect(await screen.findByText(/Zone en conflit/i)).toBeInTheDocument()
  })

  it('affiche les valeurs des comptages précédents lorsqu’ils sont disponibles', async () => {
    getConflictZoneDetailMock.mockResolvedValueOnce({
      locationId: baseLocation.id,
      locationCode: baseLocation.code,
      locationLabel: baseLocation.label,
      runs: [
        { runId: 'run-1', countType: 1, completedAtUtc: '2024-01-01T10:00:00Z', ownerDisplayName: 'Alice' },
        { runId: 'run-2', countType: 2, completedAtUtc: '2024-01-01T11:00:00Z', ownerDisplayName: 'Bob' },
      ],
      items: [
        {
          productId: 'prod-1',
          ean: '0123456789012',
          qtyC1: 10,
          qtyC2: 8,
          delta: 2,
          allCounts: [
            { runId: 'run-1', countType: 1, quantity: 10 },
            { runId: 'run-2', countType: 2, quantity: 8 },
          ],
        },
      ],
    })
    fetchProductByEanMock.mockResolvedValue({
      ean: '0123456789012',
      name: 'Produit 0123456789012',
      sku: 'SKU-0123456789012',
    })

    renderSessionPage(CountType.Count3)

    await waitFor(() => expect(getConflictZoneDetailMock).toHaveBeenCalled())
    const conflictSummaries = await screen.findAllByTestId('scanned-item-conflicts')
    expect(conflictSummaries).not.toHaveLength(0)
    const summaryContent = conflictSummaries[0].textContent ?? ''
    expect(summaryContent).toContain('c110')
    expect(summaryContent).toContain('c28')
  })

  it('propose le scan au troisième comptage, comme aux comptages suivants', async () => {
    renderSessionPage(CountType.Count3)

    const conflictHeaders = await screen.findAllByText(/Zone en conflit/i)
    expect(conflictHeaders.length).toBeGreaterThan(0)
    expect(screen.getByLabelText(/Scanner \(douchette ou saisie\)/i)).toBeInTheDocument()
    expect(screen.getByTestId('btn-scan-camera')).toBeInTheDocument()
    expect(screen.getByTestId('btn-open-catalogue')).toBeInTheDocument()
  })

  it('préremplit les références en conflit avec une quantité à zéro', async () => {
    getConflictZoneDetailMock.mockResolvedValue({
      locationId: baseLocation.id,
      locationCode: baseLocation.code,
      locationLabel: baseLocation.label,
      items: [
        { productId: 'prod-1', ean: '0123456789012', qtyC1: 10, qtyC2: 8, delta: 2, sku: 'SKU-1' },
        { productId: 'prod-2', ean: '0001112223334', qtyC1: 5, qtyC2: 6, delta: -1, sku: 'SKU-2' },
      ],
    })
    fetchProductByEanMock.mockImplementation(async (ean) => ({
      ean,
      name: `Produit ${ean}`,
      sku: `SKU-${ean}`,
    }))

    renderSessionPage(CountType.Count3)

    await waitFor(() => expect(getConflictZoneDetailMock).toHaveBeenCalled())
    const scannedItems = await screen.findAllByTestId('scanned-item')
    expect(scannedItems).toHaveLength(2)
    expect(
      scannedItems.some((element) => /Produit 0123456789012/.test(element.textContent ?? '')),
    ).toBe(true)
    expect(
      scannedItems.some((element) => /Produit 0001112223334/.test(element.textContent ?? '')),
    ).toBe(true)

    const inputs = await screen.findAllByTestId('quantity-input')
    expect(inputs).toHaveLength(2)
    expect(inputs[0]).toHaveValue('0')
    expect(inputs[1]).toHaveValue('0')

    // Rien n'est encore validé : la clôture attend que chaque ligne passe par OK.
    const completeButton = await screen.findByTestId('btn-complete-run')
    expect(completeButton).toBeDisabled()
  })

  it('ignore les doublons de références en conflit', async () => {
    getConflictZoneDetailMock.mockResolvedValue({
      locationId: baseLocation.id,
      locationCode: baseLocation.code,
      locationLabel: baseLocation.label,
      items: [
        { productId: 'prod-1', ean: '185323000132', qtyC1: 3, qtyC2: 5, delta: -2, sku: 'SKU-ROLLBAR' },
        { productId: 'prod-1', ean: '185323000132', qtyC1: 3, qtyC2: 5, delta: -2, sku: 'SKU-ROLLBAR' },
        { productId: 'prod-2', ean: '185323000132', qtyC1: 1, qtyC2: 0, delta: 1, sku: 'SKU-ROLLBAR' },
      ],
    })

    fetchProductByEanMock.mockResolvedValue({
      ean: '185323000132',
      name: 'Produit Rollbar',
      sku: 'SKU-ROLLBAR',
    })

    renderSessionPage(CountType.Count3)

    await waitFor(() => expect(getConflictZoneDetailMock).toHaveBeenCalled())

    await waitFor(() => {
      const scannedItems = screen.getAllByTestId('scanned-item')
      expect(scannedItems).toHaveLength(1)
      expect(within(scannedItems[0]).getByText('Produit Rollbar')).toBeInTheDocument()
    })
    expect(fetchProductByEanMock).toHaveBeenCalledTimes(1)
  })

  it('permet de terminer un comptage de résolution avec des quantités à zéro', async () => {
    getConflictZoneDetailMock.mockResolvedValue({
      locationId: baseLocation.id,
      locationCode: baseLocation.code,
      locationLabel: baseLocation.label,
      runs: [
        { runId: 'run-1', countType: 1, completedAtUtc: '2024-01-01T10:00:00Z', ownerDisplayName: 'Alice' },
        { runId: 'run-2', countType: 2, completedAtUtc: '2024-01-01T11:00:00Z', ownerDisplayName: 'Bob' },
      ],
      items: [
        { productId: 'prod-1', ean: '0123456789012', qtyC1: 1, qtyC2: 0, delta: 1, sku: 'SKU-1' },
      ],
    })
    fetchProductByEanMock.mockResolvedValue({
      ean: '0123456789012',
      name: 'Produit 0123456789012',
      sku: 'SKU-1',
    })
    completeInventoryRunMock.mockResolvedValue({
      runId: 'run-conflict-complete',
      inventorySessionId: 'session-conflict',
      locationId: baseLocation.id,
      countType: CountType.Count3,
      completedAtUtc: '2024-01-02T00:00:00.000Z',
      itemsCount: 1,
      totalQuantity: 0,
    })

    const user = userEvent.setup()
    renderSessionPage(CountType.Count3)

    await user.click(await screen.findByTestId('btn-validate-item'))
    const completeButton = await screen.findByTestId('btn-complete-run')
    expect(completeButton).not.toBeDisabled()

    await user.click(completeButton)

    const [confirmButton] = await screen.findAllByTestId('btn-confirm-complete')
    await user.click(confirmButton)

    await waitFor(() => expect(completeInventoryRunMock).toHaveBeenCalled())
    const [, payload] = completeInventoryRunMock.mock.calls[0] ?? []
    expect(payload?.items).toEqual([
      expect.objectContaining({ ean: '0123456789012', quantity: 0 }),
    ])
    expect(payload?.countType).toBe(CountType.Count3)
  })
})

describe('InventorySessionPage - comptage de résolution : liste figée et validation', () => {
  const EAN_A = '0123456789012'
  const EAN_B = '0001112223334'

  beforeEach(() => {
    fetchProductByEanMock.mockReset()
    getConflictZoneDetailMock.mockReset()
    completeInventoryRunMock.mockReset()
    startInventoryRunMock.mockReset()
    getConflictZoneDetailMock.mockResolvedValue({
      locationId: baseLocation.id,
      locationCode: baseLocation.code,
      locationLabel: baseLocation.label,
      items: [
        { productId: 'prod-a', ean: EAN_A, qtyC1: 4, qtyC2: 6, delta: -2, sku: 'SKU-A' },
        { productId: 'prod-b', ean: EAN_B, qtyC1: 0, qtyC2: 2, delta: -2, sku: 'SKU-B' },
      ],
    })
    fetchProductByEanMock.mockImplementation(async (ean) => ({
      ean,
      name: ean === EAN_A ? 'Produit A' : ean === EAN_B ? 'Produit B' : `Produit ${ean}`,
      sku: `SKU-${ean}`,
    }))
  })

  const toCountEans = () =>
    within(screen.getByTestId('conflict-to-count-list'))
      .queryAllByTestId('scanned-item')
      .map((element) => element.getAttribute('data-ean'))

  const validatedEans = () =>
    within(screen.getByTestId('conflict-validated-list'))
      .queryAllByTestId('scanned-item')
      .map((element) => element.getAttribute('data-ean'))

  const rowFor = (ean: string) => {
    const row = screen
      .getAllByTestId('scanned-item')
      .find((element) => element.getAttribute('data-ean') === ean)
    if (!row) {
      throw new Error(`Ligne ${ean} introuvable`)
    }
    return row
  }

  const waitForConflictRows = async () => {
    await waitFor(() => expect(screen.getAllByTestId('scanned-item')).toHaveLength(2))
  }

  it('garde l’ordre de la liste quand une quantité change', async () => {
    const user = userEvent.setup()
    renderSessionPage(CountType.Count3)
    await waitForConflictRows()

    await user.click(within(rowFor(EAN_B)).getByRole('button', { name: 'Ajouter' }))

    expect(toCountEans()).toEqual([EAN_A, EAN_B])
    expect(within(rowFor(EAN_B)).getByTestId('quantity-input')).toHaveValue('1')
  })

  it('déplace la ligne dans « Déjà validés » avec le bouton OK', async () => {
    const user = userEvent.setup()
    renderSessionPage(CountType.Count3)
    await waitForConflictRows()

    await user.click(within(rowFor(EAN_A)).getByTestId('btn-validate-item'))

    expect(toCountEans()).toEqual([EAN_B])
    expect(validatedEans()).toEqual([EAN_A])
    expect(screen.getByRole('heading', { name: 'C3 validé' })).toBeInTheDocument()
  })

  it('garde une référence en écart à 0 quand on appuie sur − ou qu’on saisit 0', async () => {
    const user = userEvent.setup()
    renderSessionPage(CountType.Count3)
    await waitForConflictRows()

    await user.click(within(rowFor(EAN_A)).getByRole('button', { name: 'Retirer' }))
    expect(toCountEans()).toEqual([EAN_A, EAN_B])
    expect(within(rowFor(EAN_A)).getByTestId('quantity-input')).toHaveValue('0')

    const inputB = within(rowFor(EAN_B)).getByTestId('quantity-input')
    await user.click(within(rowFor(EAN_B)).getByRole('button', { name: 'Ajouter' }))
    // Remplace le « 1 » affiché par « 0 », comme un opérateur qui corrige la saisie.
    await user.type(inputB, '0{Enter}', { initialSelectionStart: 0, initialSelectionEnd: 1 })
    expect(toCountEans()).toEqual([EAN_A, EAN_B])
    expect(within(rowFor(EAN_B)).getByTestId('quantity-input')).toHaveValue('0')
  })

  it('valide la quantité saisie avant de passer la ligne en « Déjà validés »', async () => {
    const user = userEvent.setup()
    renderSessionPage(CountType.Count3)
    await waitForConflictRows()

    const input = within(rowFor(EAN_A)).getByTestId('quantity-input')
    await user.clear(input)
    await user.type(input, '5')
    await user.click(within(rowFor(EAN_A)).getByTestId('btn-validate-item'))

    expect(validatedEans()).toEqual([EAN_A])
    expect(within(rowFor(EAN_A)).getByTestId('validated-quantity')).toHaveTextContent('c3 5 unités')
    expect(within(rowFor(EAN_A)).queryByTestId('quantity-input')).not.toBeInTheDocument()
  })

  it('« Modifier » remet la ligne validée à sa place dans la liste à compter, avec sa quantité', async () => {
    const user = userEvent.setup()
    renderSessionPage(CountType.Count3)
    await waitForConflictRows()

    await user.click(within(rowFor(EAN_A)).getByRole('button', { name: 'Ajouter' }))
    await user.click(within(rowFor(EAN_A)).getByTestId('btn-validate-item'))
    await user.click(within(rowFor(EAN_A)).getByRole('button', { name: 'Modifier Produit A' }))

    expect(toCountEans()).toEqual([EAN_A, EAN_B])
    expect(validatedEans()).toEqual([])
    expect(within(rowFor(EAN_A)).getByTestId('quantity-input')).toHaveValue('1')
  })

  it('bloque la clôture tant qu’une référence n’est pas validée', async () => {
    const user = userEvent.setup()
    renderSessionPage(CountType.Count3)
    await waitForConflictRows()

    await user.click(within(rowFor(EAN_A)).getByTestId('btn-validate-item'))

    expect(screen.getByTestId('btn-complete-run')).toBeDisabled()
    expect(screen.getByTestId('complete-run-blocked-hint')).toHaveTextContent('1 référence')
  })

  it('termine une fois toutes les références validées, lignes à 0 comprises', async () => {
    completeInventoryRunMock.mockResolvedValue({
      runId: 'run-c3',
      inventorySessionId: 'session-c3',
      locationId: baseLocation.id,
      countType: CountType.Count3,
      completedAtUtc: '2024-01-02T00:00:00.000Z',
      itemsCount: 2,
      totalQuantity: 2,
    })
    const user = userEvent.setup()
    renderSessionPage(CountType.Count3)
    await waitForConflictRows()

    await user.click(within(rowFor(EAN_A)).getByRole('button', { name: 'Ajouter' }))
    await user.click(within(rowFor(EAN_A)).getByRole('button', { name: 'Ajouter' }))
    await user.click(within(rowFor(EAN_A)).getByTestId('btn-validate-item'))
    await user.click(within(rowFor(EAN_B)).getByTestId('btn-validate-item'))

    expect(screen.queryByTestId('complete-run-blocked-hint')).not.toBeInTheDocument()
    await user.click(screen.getByTestId('btn-complete-run'))
    const [confirmButton] = await screen.findAllByTestId('btn-confirm-complete')
    await user.click(confirmButton)

    await waitFor(() => expect(completeInventoryRunMock).toHaveBeenCalled())
    const [, payload] = completeInventoryRunMock.mock.calls[0] ?? []
    expect(payload?.items).toEqual([
      expect.objectContaining({ ean: EAN_A, quantity: 2 }),
      expect.objectContaining({ ean: EAN_B, quantity: 0 }),
    ])
  })

  it('ajoute via le catalogue un équipement oublié en C1/C2 : en tête de liste, à valider', async () => {
    const forgotten = {
      id: 'cat-oublie',
      sku: 'SKU-OUBLI',
      ean: '7770000000001',
      name: 'Équipement oublié',
      group: 'Lumière',
      subGroup: 'Gélatines',
    }
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ items: [forgotten] }) })
    const originalFetch = global.fetch
    global.fetch = fetchMock as unknown as typeof fetch
    startInventoryRunMock.mockResolvedValue({ runId: 'run-c3' } as Awaited<
      ReturnType<typeof inventoryApi.startInventoryRun>
    >)

    const user = userEvent.setup()
    renderSessionPage(CountType.Count3)
    try {
      await waitForConflictRows()
      await user.click(screen.getByTestId('btn-open-catalogue'))
      await user.type(await screen.findByPlaceholderText('Rechercher (SKU / EAN / nom)'), 'oublié')
      await user.click(await screen.findByTestId('products-modal-row-cat-oublie'))

      await waitFor(() => expect(toCountEans()).toEqual([forgotten.ean, EAN_A, EAN_B]))
      expect(within(rowFor(forgotten.ean)).getByTestId('out-of-list-notice')).toBeInTheDocument()
      expect(screen.getByTestId('btn-complete-run')).toBeDisabled()
    } finally {
      global.fetch = originalFetch
    }
  })

  it.each([3, 4])(
    'comptage %i : un produit relu reste à sa place, un produit hors liste arrive en tête avec un message',
    async (countType) => {
    startInventoryRunMock.mockResolvedValue({ runId: `run-c${countType}` } as Awaited<
      ReturnType<typeof inventoryApi.startInventoryRun>
    >)
    const user = userEvent.setup()
    renderSessionPage(countType as CountType)
    await waitForConflictRows()

    const scanInput = screen.getByLabelText(/Scanner \(douchette ou saisie\)/i)
    await user.type(scanInput, EAN_B)
    await waitFor(() => expect(screen.getByTestId('status-message').textContent).toContain('Produit B'))
    expect(toCountEans()).toEqual([EAN_A, EAN_B])
    await waitFor(() => expect(rowFor(EAN_B)).toHaveAttribute('data-highlighted', 'true'))
    // Le curseur passe sur la quantité de la ligne relue (à l'image suivante) : on attend ce déplacement
    // avant de revenir dans le champ de scan, sinon la frappe suivante peut finir dans la quantité.
    await waitFor(() => expect(within(rowFor(EAN_B)).getByTestId('quantity-input')).toHaveFocus())

    const outOfListEan = '9998887776665'
    await user.type(scanInput, outOfListEan)
    await waitFor(() => expect(toCountEans()).toEqual([outOfListEan, EAN_A, EAN_B]))
    expect(within(rowFor(outOfListEan)).getByTestId('out-of-list-notice')).toBeInTheDocument()
    expect(within(rowFor(EAN_A)).queryByTestId('out-of-list-notice')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: `C${countType} validé` })).toBeInTheDocument()
    },
  )
})

describe('InventorySessionPage - catalogue', () => {
  beforeEach(() => {
    fetchProductByEanMock.mockReset()
    getConflictZoneDetailMock.mockReset()
  })

  it('permet d’ajouter un produit via le catalogue', async () => {
    const catalogueProduct = {
      id: 'cat-prod-900',
      sku: 'SKU-900',
      ean: '9000000000000',
      name: 'Produit catalogue',
      group: 'Films',
      subGroup: 'Blu-ray',
    }
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ items: [catalogueProduct] }),
    })
    const originalFetch = global.fetch
    global.fetch = fetchMock as unknown as typeof fetch

    fetchProductByEanMock.mockResolvedValue({
      ean: '9000000000000',
      sku: 'SKU-900',
      name: 'Produit catalogue',
      subGroup: 'Blu-ray',
    })

    const user = userEvent.setup()
    renderSessionPage(CountType.Count1)

    try {
      const openButton = await screen.findByTestId('btn-open-catalogue')
      await user.click(openButton)

      const searchInput = await screen.findByPlaceholderText('Rechercher (SKU / EAN / nom)')
      await user.type(searchInput, 'Catalogue')

      await waitFor(() => expect(fetchMock).toHaveBeenCalled())

      const option = await screen.findByTestId('products-modal-row-cat-prod-900')
      await user.click(option)

      await waitFor(() => expect(fetchProductByEanMock).toHaveBeenCalledWith('9000000000000'))
      await waitFor(() => expect(screen.getByText('Produit catalogue')).toBeInTheDocument())
      expect(screen.queryByText('Ajout manuel')).not.toBeInTheDocument()
    } finally {
      global.fetch = originalFetch
    }
  })
})

describe('InventorySessionPage - navigation', () => {
  it('redirige vers la page de scan caméra', async () => {
    const user = userEvent.setup()
    renderSessionPage(CountType.Count1)

    const [button] = await screen.findAllByTestId('btn-scan-camera')
    await user.click(button)

    await waitFor(() => {
      const paths = screen.getAllByTestId('current-path').map((element) => element.textContent)
      expect(paths).toContain('/inventory/scan-camera')
    })
  })
})

describe('InventorySessionPage - complétion', () => {
  beforeEach(() => {
    fetchProductByEanMock.mockReset()
    getConflictZoneDetailMock.mockReset()
    completeInventoryRunMock.mockReset()
    completeInventoryRunMock.mockResolvedValue({
      runId: 'run-complete',
      inventorySessionId: 'session-complete',
      locationId: 'location-test',
      countType: CountType.Count1,
      completedAtUtc: '2024-01-01T00:00:00.000Z',
      itemsCount: 1,
      totalQuantity: 1,
    })
  })

  it('affiche un message explicite lorsqu’un code contient un caractère interdit', async () => {
    const user = userEvent.setup()
    renderSessionPage(CountType.Count1)

    await waitFor(() => expect(inventoryControls.initializeItems).toBeDefined())

    act(() => {
      inventoryControls.initializeItems?.([
        {
          product: { ean: '@@@', name: 'Produit invalide', sku: 'SKU-INVALID' },
          quantity: 2,
          isManual: true,
        },
      ])
    })

    expect(await screen.findByText('Produit invalide')).toBeInTheDocument()

    const [completeButton] = await screen.findAllByTestId('btn-complete-run')
    expect(completeButton).not.toBeDisabled()

    await user.click(completeButton)

    const [confirmButton] = await screen.findAllByTestId('btn-confirm-complete')
    await user.click(confirmButton)

    const errorMessage = await screen.findByText((content) =>
      content.includes('certains articles ont un EAN invalide'),
    )
    expect(errorMessage.textContent).toContain('@@@')
    expect(completeInventoryRunMock).not.toHaveBeenCalled()
  })

  it('autorise la clôture avec un code alphanumérique court', async () => {
    const user = userEvent.setup()
    renderSessionPage(CountType.Count1)

    await waitFor(() => expect(inventoryControls.initializeItems).toBeDefined())

    act(() => {
      inventoryControls.initializeItems?.([
        {
          product: { ean: '2066B', name: 'Produit catalogue', sku: 'SKU-2066B' },
          quantity: 1,
          isManual: false,
        },
      ])
    })

    const [completeButton] = await screen.findAllByTestId('btn-complete-run')
    await user.click(completeButton)

    const [confirmButton] = await screen.findAllByTestId('btn-confirm-complete')
    await user.click(confirmButton)

    await waitFor(() => expect(completeInventoryRunMock).toHaveBeenCalled())
    const payload = completeInventoryRunMock.mock.calls[0]?.[1]
    expect(payload?.items).toEqual([
      expect.objectContaining({ ean: '2066B', quantity: 1 }),
    ])
  })
})

const createInventoryItem = (
  overrides: Partial<InventoryItem> & { product?: Product },
): InventoryItem => ({
  id: overrides.id ?? `item-${Math.random().toString(36).slice(2)}`,
  product:
    overrides.product ?? {
      ean: '0000000000000',
      name: 'Produit par défaut',
      sku: 'SKU-DEFAULT',
    },
  quantity: overrides.quantity ?? 1,
  lastScanAt: overrides.lastScanAt ?? new Date().toISOString(),
  isManual: overrides.isManual ?? false,
  addedAt: overrides.addedAt ?? Date.now(),
  hasConflict: overrides.hasConflict,
})

describe('aggregateItemsForCompletion', () => {
  it('additionne les quantités pour un même EAN', () => {
    const now = new Date().toISOString()
    const items: InventoryItem[] = [
      createInventoryItem({
        product: { ean: '1234567890123', name: 'Produit 1', sku: 'SKU-1' },
        quantity: 2,
        lastScanAt: now,
        isManual: false,
      }),
      createInventoryItem({
        product: { ean: '1234567890123', name: 'Produit 1', sku: 'SKU-1' },
        quantity: 3,
        lastScanAt: now,
        isManual: true,
      }),
      createInventoryItem({
        product: { ean: '9999999999999', name: 'Produit 2', sku: 'SKU-2' },
        quantity: 1,
        lastScanAt: now,
        isManual: false,
      }),
    ]

    const result = aggregateItemsForCompletion(items)

    expect(result).toEqual([
      { ean: '1234567890123', quantity: 5, isManual: true },
      { ean: '9999999999999', quantity: 1, isManual: false },
    ])
  })

  it("ignore les lignes sans EAN valide ou quantité positive", () => {
    const now = new Date().toISOString()
    const items: InventoryItem[] = [
      createInventoryItem({
        product: { ean: '   ', name: 'Produit invalide', sku: 'SKU-INVALID' },
        quantity: 4,
        lastScanAt: now,
      }),
      createInventoryItem({
        product: { ean: '5555555555555', name: 'Produit 3', sku: 'SKU-3' },
        quantity: 0,
        lastScanAt: now,
      }),
      createInventoryItem({
        product: { ean: '6666666666666', name: 'Produit 4', sku: 'SKU-4' },
        quantity: -2,
        lastScanAt: now,
      }),
      createInventoryItem({
        product: { ean: '2066B', name: 'Produit 5', sku: 'SKU-5' },
        quantity: 3,
        lastScanAt: now,
      }),
    ]

    const result = aggregateItemsForCompletion(items)

    expect(result).toEqual([{ ean: '2066B', quantity: 3, isManual: false }])
  })

  it('normalise les EAN contenant des séparateurs non numériques', () => {
    const now = new Date().toISOString()
    const items: InventoryItem[] = [
      createInventoryItem({
        product: { ean: '2015\u202f02\u202f810', name: 'Produit 5', sku: 'SKU-5' },
        quantity: 1,
        lastScanAt: now,
      }),
      createInventoryItem({
        product: { ean: '2015-02-810', name: 'Produit 6', sku: 'SKU-6' },
        quantity: 2,
        lastScanAt: now,
      }),
    ]

    const result = aggregateItemsForCompletion(items)

    expect(result).toEqual([{ ean: '201502810', quantity: 3, isManual: false }])
  })

  it("inclut les quantités nulles lorsqu'elles sont requises", () => {
    const now = new Date().toISOString()
    const items: InventoryItem[] = [
      createInventoryItem({
        product: { ean: '0001112223334', name: 'Produit zéro', sku: 'SKU-0' },
        quantity: 0,
        lastScanAt: now,
      }),
      createInventoryItem({
        product: { ean: '1234567890123', name: 'Produit 1', sku: 'SKU-1' },
        quantity: 2,
        lastScanAt: now,
      }),
    ]

    const result = aggregateItemsForCompletion(items, { includeZeroQuantities: true })

    expect(result).toEqual([
      { ean: '0001112223334', quantity: 0, isManual: false },
      { ean: '1234567890123', quantity: 2, isManual: false },
    ])
  })
})
