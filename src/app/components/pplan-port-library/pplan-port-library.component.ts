import { Component, input, output } from '@angular/core';
import type { Port } from '../../models/crew.models';
import type { PplanPilotPort } from '../../models/pplan-pilot-library.models';
import { pilotPortHomeCode } from '../../utils/pplan-pilot-library.util';
import { PplanPilotPortSelectComponent } from '../pplan-pilot-port-select/pplan-pilot-port-select.component';

@Component({
  selector: 'app-pplan-port-library',
  imports: [PplanPilotPortSelectComponent],
  templateUrl: './pplan-port-library.component.html',
  styleUrl: './pplan-port-library.component.css',
})
export class PplanPortLibraryComponent {
  readonly ready = input(false);
  readonly error = input('');
  readonly depQuery = input('');
  readonly arrQuery = input('');
  readonly depPort = input<PplanPilotPort | null>(null);
  readonly arrPort = input<PplanPilotPort | null>(null);
  readonly portOptions = input<PplanPilotPort[]>([]);
  readonly homePorts = input<readonly Pick<Port, 'name' | 'code'>[]>([]);
  readonly depOverrideId = input('');
  readonly arrOverrideId = input('');

  readonly depOverride = output<string>();
  readonly arrOverride = output<string>();
  readonly fillPublications = output<void>();

  protected onDep(id: string): void {
    this.depOverride.emit(id);
  }

  protected onArr(id: string): void {
    this.arrOverride.emit(id);
  }

  protected portCode(port: PplanPilotPort): string {
    return pilotPortHomeCode(port, this.homePorts());
  }
}
