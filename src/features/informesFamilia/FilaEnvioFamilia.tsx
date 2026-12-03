// 03/12/2026 (Jose: «he mandado el mismo documento de Ainhoa a todos»). Los PDF y los
// enlaces eran correctos; WhatsApp del ordenador puede dejar escrito el mensaje del
// chat anterior. Cada fila enseña de quién es el informe y el final del enlace para
// comprobarlo antes de pulsar Enviar, y deja copiar el mensaje si WhatsApp no lo cambia.
import React from 'react';
import { esMovil, whatsappDirecto } from '../agenda/GruposTableroAgenda';
import { nombrePila } from '../intensivos/envioInformesLogic';

type Props = {
  telefono: string;
  ninos: { nombre: string; url: string }[];
  mensaje: string;
  enviado: boolean;
  onEnviado: () => void;
};

const codigo = (url: string) => /informe=([a-z0-9]+)/i.exec(url)?.[1] || '';

export function FilaEnvioFamilia({ telefono, ninos, mensaje, enviado, onEnviado }: Props) {
  const [copiado, setCopiado] = React.useState(false);
  const listo = ninos.length > 0 && ninos.every((n) => n.url);
  const nombres = ninos.map((n) => nombrePila(n.nombre)).join(' y ');
  return (
    <li className={enviado ? 'is-enviado' : ''}>
      <div>
        <b>{nombres}</b>
        <span>
          {ninos.length > 1 ? `Un mensaje · ${ninos.length} informes · ` : ''}+{telefono}
        </span>
        {listo && (
          <span className="ifa-comprobar">
            Comprueba en WhatsApp: «… de {nombres} …» · enlace {ninos.map((n) => `…${codigo(n.url)}`).join(', ')}
          </span>
        )}
      </div>
      {listo ? (
        <div className="ifa-envio-btns">
          <a
            className="ifa-wa"
            href={whatsappDirecto(`https://wa.me/${telefono}?text=${encodeURIComponent(mensaje)}`)}
            {...(esMovil() ? { target: '_blank', rel: 'noreferrer' } : {})}
            onClick={onEnviado}
          >
            {enviado ? '✓ Abierto' : 'WhatsApp'}
          </a>
          <button
            type="button"
            className="ifa-copiar"
            onClick={() => {
              void navigator.clipboard?.writeText(mensaje).then(() => {
                setCopiado(true);
                setTimeout(() => setCopiado(false), 1800);
              });
            }}
          >
            {copiado ? '✓ Copiado' : 'Copiar mensaje'}
          </button>
        </div>
      ) : (
        <span className="ifa-espera">Prepara los PDF</span>
      )}
    </li>
  );
}

export const AVISO_WHATSAPP_ORDENADOR =
  'En el ordenador, WhatsApp a veces deja escrito el mensaje del chat anterior. Antes de pulsar Enviar, comprueba que pone el nombre del niño de esa familia. Si no, borra el texto y usa «Copiar mensaje».';
