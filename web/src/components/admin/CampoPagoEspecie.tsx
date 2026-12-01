'use client'

// No. de Pago en Especie (INBAL-330): el prefijo PE- queda fijo a la vista y se capturan los
// cinco dígitos. Se guarda el identificador completo ("PE-00125") como texto, con sus ceros.
import { FieldDescription, FieldError, FieldLabel, useField, useFormFields } from '@payloadcms/ui'
import type { TextFieldClientProps } from 'payload'

import {
  DIGITOS_PAGO_ESPECIE,
  digitosPagoEspecie,
  PREFIJO_PAGO_ESPECIE,
  pagoEspecieDeDigitos,
} from '../../lib/pago-especie'

export function CampoPagoEspecie({ field, path, readOnly }: TextFieldClientProps) {
  const { value, setValue, showError, disabled } = useField<string | null>({ path })
  const id = `field-${path.replace(/\./g, '__')}`
  const bloqueado = Boolean(readOnly || disabled || field.admin?.readOnly)
  // Sin No. SIGROPAM (INBAL-330) este número identifica la obra: es obligatorio.
  const sinSigropam = useFormFields(([f]) => Boolean(f.sinSigropam?.value))

  return (
    <div
      className={`field-type text campo-pago-especie${showError ? ' error' : ''}`}
      style={field.admin?.width ? { width: field.admin.width } : undefined}
    >
      <FieldLabel label={field.label} required={field.required || sinSigropam} path={path} />
      <div className="field-type__wrap">
        <FieldError path={path} showError={showError} />
        <div className="campo-pago-especie__caja">
          <span className="campo-pago-especie__prefijo" aria-hidden="true">
            {PREFIJO_PAGO_ESPECIE}
          </span>
          <input
            id={id}
            name={path}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={DIGITOS_PAGO_ESPECIE + PREFIJO_PAGO_ESPECIE.length}
            placeholder="00125"
            value={digitosPagoEspecie(value)}
            readOnly={bloqueado}
            onChange={(e) => setValue(pagoEspecieDeDigitos(digitosPagoEspecie(e.target.value)))}
          />
        </div>
      </div>
      <FieldDescription
        description={
          sinSigropam
            ? 'Obligatorio: la obra no tiene No. SIGROPAM y se identifica por este número (su ficha queda en /obras/PE-00125). Escribe los cinco dígitos.'
            : field.admin?.description
        }
        path={path}
      />
    </div>
  )
}
