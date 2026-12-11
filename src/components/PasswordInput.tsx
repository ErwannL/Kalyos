"use client";

import { useState, type InputHTMLAttributes } from "react";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  id: string;
  /** Libellés du bouton, fournis par le dictionnaire de l'appelant (site public ou admin). */
  showLabel: string;
  hideLabel: string;
};

/** Champ mot de passe avec un bouton « Afficher / Masquer » (clavier et lecteur d'écran : aria-pressed, aria-controls). */
export default function PasswordInput({ id, showLabel, hideLabel, ...input }: Props) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="password-field">
      <input {...input} id={id} type={visible ? "text" : "password"} autoCapitalize="off" spellCheck={false} />
      <button
        type="button"
        className="password-toggle secondary"
        aria-controls={id}
        aria-pressed={visible}
        onClick={() => setVisible((v) => !v)}
      >
        {visible ? hideLabel : showLabel}
      </button>
    </div>
  );
}
