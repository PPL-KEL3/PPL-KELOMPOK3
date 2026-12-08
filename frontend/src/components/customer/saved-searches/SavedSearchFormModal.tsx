'use client'

import { useEffect, useState, type FormEvent } from 'react'
import type { Category } from '@/types/category'
import type {
  SavedSearchFormErrors,
  SavedSearchFormInput,
  SavedSearchItem,
} from '@/types/saved-search'
import type { SavedSearchMutationResult } from '@/hooks/useSavedSearches'

const RADIUS_OPTIONS = [
  { value: '', label: 'Semua Radius' },
  { value: '5', label: 'Maksimal 5 km' },
  { value: '10', label: 'Maksimal 10 km' },
  { value: '25', label: 'Maksimal 25 km' },
  { value: '50', label: 'Maksimal 50 km' },
]

interface SavedSearchFormModalProps {
  open: boolean
  mode: 'create' | 'edit'
  initialItem?: SavedSearchItem | null
  initialCriteria?: Partial<SavedSearchFormInput>
  categories: Category[]
  submitting: boolean
  onClose: () => void
  onSubmit: (input: SavedSearchFormInput) => Promise<SavedSearchMutationResult>
}

export function SavedSearchFormModal({
  open,
  mode,
  initialItem,
  initialCriteria,
  categories,
  submitting,
  onClose,
  onSubmit,
}: SavedSearchFormModalProps) {
  const [name, setName] = useState('')
  const [keyword, setKeyword] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [location, setLocation] = useState('')
  const [radiusKm, setRadiusKm] = useState('')
  const [errors, setErrors] = useState<SavedSearchFormErrors>({})

  const initialName = initialCriteria?.name ?? ''
  const initialKeyword = initialCriteria?.keyword ?? ''
  const initialCategoryId = initialCriteria?.categoryId ?? ''
  const initialLocation = initialCriteria?.location ?? ''
  const initialRadiusKm = initialCriteria?.radiusKm ?? ''

  useEffect(() => {
    if (!open) return

    if (mode === 'edit' && initialItem) {
      setName(initialItem.name)
      setKeyword(initialItem.keyword)
      setCategoryId(initialItem.categoryId)
      setLocation(initialItem.location)
      setRadiusKm(
        initialItem.radiusKm !== null ? String(initialItem.radiusKm) : ''
      )
    } else {
      setName(initialName)
      setKeyword(initialKeyword)
      setCategoryId(initialCategoryId)
      setLocation(initialLocation)
      setRadiusKm(initialRadiusKm)
    }
    setErrors({})
  }, [
    open,
    mode,
    initialItem,
    initialName,
    initialKeyword,
    initialCategoryId,
    initialLocation,
    initialRadiusKm,
  ])

  if (!open) return null

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const result = await onSubmit({
      name,
      keyword,
      categoryId,
      location,
      radiusKm,
    })

    if (!result.ok) {
      setErrors(result.errors)
      return
    }

    onClose()
  }

  return (
    <div
      className="sav-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="saved-search-form-title"
    >
      <div className="sav-modal">
        <span className="dash-card__eyebrow">
          {mode === 'edit' ? 'Ubah Pencarian Tersimpan' : 'Simpan Pencarian Jasa'}
        </span>
        <h3 id="saved-search-form-title" style={{ marginTop: '6px' }}>
          {mode === 'edit'
            ? 'Edit nama dan kriteria pencarian'
            : 'Simpan kriteria pencarian jasa'}
        </h3>
        <p>
          Berikan nama yang mudah diingat dan tentukan minimal satu kriteria
          pencarian.
        </p>

        <form className="sav-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
          <div className="sav-field">
            <label htmlFor="saved-search-name">Nama Pencarian *</label>
            <input
              id="saved-search-name"
              type="text"
              placeholder="Contoh: Servis AC Sukajadi"
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }))
              }}
            />
            {errors.name && (
              <span className="sav-field__error" role="alert">
                {errors.name}
              </span>
            )}
          </div>

          <div className="sav-field">
            <label htmlFor="saved-search-keyword">Kata Kunci</label>
            <input
              id="saved-search-keyword"
              type="text"
              placeholder="Contoh: AC, perbaikan atap, listrik"
              value={keyword}
              onChange={(event) => {
                setKeyword(event.target.value)
                if (errors.criteria) {
                  setErrors((prev) => ({ ...prev, criteria: undefined }))
                }
              }}
            />
          </div>

          <div className="sav-field">
            <label htmlFor="saved-search-category">Kategori Layanan</label>
            <select
              id="saved-search-category"
              value={categoryId}
              onChange={(event) => {
                setCategoryId(event.target.value)
                if (errors.criteria) {
                  setErrors((prev) => ({ ...prev, criteria: undefined }))
                }
              }}
            >
              <option value="">Semua Kategori</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div className="sav-field">
            <label htmlFor="saved-search-location">Lokasi / Area</label>
            <input
              id="saved-search-location"
              type="text"
              placeholder="Contoh: Coblong, Bandung"
              value={location}
              onChange={(event) => {
                setLocation(event.target.value)
                if (errors.criteria) {
                  setErrors((prev) => ({ ...prev, criteria: undefined }))
                }
              }}
            />
          </div>

          <div className="sav-field">
            <label htmlFor="saved-search-radius">Radius Jangkauan</label>
            <select
              id="saved-search-radius"
              value={radiusKm}
              onChange={(event) => {
                setRadiusKm(event.target.value)
                if (errors.criteria || errors.radiusKm) {
                  setErrors((prev) => ({
                    ...prev,
                    criteria: undefined,
                    radiusKm: undefined,
                  }))
                }
              }}
            >
              {RADIUS_OPTIONS.map((option) => (
                <option key={option.value || 'all'} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {errors.radiusKm && (
              <span className="sav-field__error" role="alert">
                {errors.radiusKm}
              </span>
            )}
          </div>

          {errors.criteria && (
            <p className="sav-field__error" role="alert">
              {errors.criteria}
            </p>
          )}

          {errors.general && (
            <p className="sav-field__error" role="alert">
              {errors.general}
            </p>
          )}

          <div className="sav-modal__actions">
            <button
              type="button"
              className="sav-secondary-btn"
              onClick={onClose}
              disabled={submitting}
            >
              Batal
            </button>
            <button
              type="submit"
              className="sav-primary-btn"
              disabled={submitting}
            >
              {submitting
                ? 'Menyimpan...'
                : mode === 'edit'
                  ? 'Simpan Perubahan'
                  : 'Simpan Pencarian'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
