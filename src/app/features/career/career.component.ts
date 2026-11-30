import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, inject, output, signal } from '@angular/core';
import { CareerService } from '../../core/career/career.service';
import { ACHIEVEMENTS, levelFor, type CompletedMatch, type ResultSeat } from '../../core/career/career.models';
import { AccessibleDialogDirective } from '../../shared/directives/accessible-dialog.directive';

@Component({
  selector: 'app-career',
  imports: [AccessibleDialogDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './career.component.html',
  styleUrl: './career.component.css'
})
export class CareerComponent {
  readonly career = inject(CareerService);
  readonly close = output<void>();
  readonly profiles = computed(() => this.career.ledger()?.profiles ?? []);
  readonly selected = signal('');
  readonly profile = computed(() => this.profiles().find(profile => profile.id === this.selected()));
  readonly tab = signal<'overview' | 'history'>('overview');
  readonly selectedMatch = signal<CompletedMatch | null>(null);
  readonly confirm = signal<'delete' | 'reset' | null>(null);
  readonly busy = signal(false);
  readonly mode = signal('');
  readonly opponents = signal('');
  readonly route = signal('');
  readonly since = signal('');
  readonly until = signal('');
  readonly history = computed(() => {
    const since = this.since() ? new Date(this.since() + 'T00:00:00').getTime() : -Infinity;
    const untilDate = this.until() ? new Date(this.until() + 'T00:00:00') : null;
    if (untilDate) untilDate.setDate(untilDate.getDate() + 1);
    const until = untilDate?.getTime() ?? Infinity;
    return (this.career.ledger()?.history ?? []).filter(match =>
      (!this.selected() || match.seats.some(seat => seat.profileId === this.selected())) &&
      (!this.mode() || (this.mode() === 'advantage' ? match.mode !== 'classic' : match.mode === this.mode())) &&
      (!this.opponents() || match.opponents === this.opponents()) &&
      (!this.route() || match.ruleset === this.route()) &&
      match.completedAt >= since && match.completedAt < until
    );
  });
  readonly breakdown = computed(() => Object.entries(this.profile()?.categories ?? {}).map(([key, totals]) => {
    const [ruleset, mode, opponents] = key.split('/');
    return { key, ruleset, mode, opponents, totals };
  }));
  private readonly date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
  readonly achievements = ACHIEVEMENTS;
  readonly levelFor = levelFor;
  readonly xpProgress = computed(() => {
    const xp = this.profile()?.xp ?? 0;
    const level = levelFor(xp);
    return { value: xp - 100 * (level - 1) ** 2, max: 100 * (2 * level - 1) };
  });

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef);
    afterNextRender(() => element.nativeElement.querySelector<HTMLElement>('h1')?.focus());
  }

  async saveName(event: SubmitEvent, field: HTMLInputElement, edit = false): Promise<void> {
    event.preventDefault();
    this.busy.set(true);
    const saved = edit
      ? await this.career.renameProfile(this.selected(), field.value)
      : await this.career.addProfile(field.value);
    if (saved) {
      if (!edit) this.selected.set(this.profiles().at(-1)?.id ?? '');
      field.value = '';
    }
    this.busy.set(false);
  }

  async confirmAction(): Promise<void> {
    const action = this.confirm();
    if (!action) return;
    this.busy.set(true);
    const saved = action === 'delete'
      ? await this.career.deleteProfile(this.selected())
      : await this.career.resetStatistics();
    if (saved) {
      if (action === 'delete') this.selected.set('');
      this.confirm.set(null);
    }
    this.busy.set(false);
  }

  label(text: string): string {
    return text === 'local' ? 'Pass and play' : text[0].toUpperCase() + text.slice(1);
  }

  matchDate(timestamp: number): string {
    return this.date.format(timestamp);
  }

  dateAttribute(timestamp: number): string {
    return new Date(timestamp).toISOString().slice(0, 10);
  }

  seatLabel(seat: ResultSeat): string {
    return this.profiles().find(profile => profile.id === seat.profileId)?.name ??
      (seat.type === 'computer' ? 'Computer' : 'Guest');
  }
}
