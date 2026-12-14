import { Pendencia } from '@sped/domain/resultado';

/** Coletor de pendencias bloqueantes e avisos de uma geracao. */
export class Pendencias {
  private readonly listaDeBloqueantes: Pendencia[] = [];
  private readonly listaDeAvisos: Pendencia[] = [];

  bloquear(pendencia: Pendencia): void {
    this.listaDeBloqueantes.push(pendencia);
  }

  avisar(pendencia: Pendencia): void {
    this.listaDeAvisos.push(pendencia);
  }

  get bloqueantes(): readonly Pendencia[] {
    return this.listaDeBloqueantes;
  }

  get avisos(): readonly Pendencia[] {
    return this.listaDeAvisos;
  }

  get haBloqueio(): boolean {
    return this.listaDeBloqueantes.length > 0;
  }
}
