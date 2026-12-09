/**
 * Surveille le FPS pendant l'animation du cube. Seules les images réellement animées comptent
 * (la boucle est à la demande : `reset()` à chaque redémarrage). Si le FPS moyen d'une fenêtre
 * de `windowMs` est sous `minFps`, `push` renvoie `true` : il faut basculer en mode dégradé.
 */
export class LowFpsMonitor {
  private frames = 0;
  private elapsed = 0;
  private warmup: number;

  constructor(
    private readonly minFps = 30,
    private readonly windowMs = 2000,
    private readonly warmupFrames = 3,
  ) {
    this.warmup = warmupFrames;
  }

  /** À appeler quand la boucle d'animation repart de l'arrêt (la première image n'a pas de durée valide). */
  reset(): void {
    this.warmup = this.warmupFrames;
  }

  /** `dtMs` : durée de l'image qui vient d'être animée. Renvoie vrai si le FPS est resté trop bas. */
  push(dtMs: number): boolean {
    if (this.warmup > 0) {
      this.warmup -= 1;
      return false;
    }
    this.frames += 1;
    this.elapsed += dtMs;
    if (this.elapsed < this.windowMs) return false;
    const fps = (this.frames * 1000) / this.elapsed;
    this.frames = 0;
    this.elapsed = 0;
    return fps < this.minFps;
  }
}
