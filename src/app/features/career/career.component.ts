import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, inject, output, signal } from '@angular/core';
import { CareerService } from '../../core/career/career.service';
import {
  ACHIEVEMENTS, AVATARS, levelFor, type CareerAvatar, type CompletedMatch, type ResultSeat
} from '../../core/career/career.models';
import { readStreak } from '../../core/career/career-ledger';
import { AccessibleDialogDirective } from '../../shared/directives/accessible-dialog.directive';

const PRIVACY = {
  delete: ['Delete profile', 'This erases the selected profile and its rewards. Historical seats become guests.'],
  history: ['Clear match history', 'This deletes detailed matches and keeps lifetime statistics and rewards.'],
  rewards: ['Reset progression', 'This clears XP and achievements for all profiles and removes reward details from history. Lifetime statistics remain available.'],
  all: ['Reset statistics', 'This clears match history, statistics, XP and achievements. Profile names and active matches remain available.'],
  clear: ['Clear Career data', 'This deletes all profiles, match history, statistics and rewards. Active matches remain available.']
} as const;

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
  readonly confirm = signal<keyof typeof PRIVACY | null>(null);
  readonly privacy = PRIVACY;
  readonly busy = signal(false);
  readonly mode = signal('');
  readonly opponents = signal('');
  readonly route = signal('');
  readonly playerCount = signal('');
  readonly result = signal('');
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
      (!this.playerCount() || match.seats.length === Number(this.playerCount())) &&
      (!this.result() || match.seats.some(seat => seat.profileId === this.selected() &&
        (this.result() === 'win' ? seat.rank === 1 : seat.rank !== 1))) &&
      match.completedAt >= since && match.completedAt < until
    );
  });
  readonly breakdown = computed(() => Object.entries(this.profile()?.categories ?? {}).map(([key, totals]) => {
    const [ruleset, mode, opponents, players] = key.split('/');
    return { key, ruleset, mode, opponents, players, totals };
  }));
  private readonly date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
  readonly achievements = ACHIEVEMENTS;
  readonly avatars = AVATARS;
  readonly levelFor = levelFor;
  readonly summary = computed(() => {
    const profile = this.profile();
    const ledger = this.career.ledger();
    if (!profile || !ledger) return null;
    const totals = profile.totals;
    const events = totals.events;
    return {
      nonWins: totals.matches - totals.wins,
      rate: totals.matches ? (100 * totals.wins / totals.matches).toFixed(1) + '%' : '—',
      average: totals.matches ? (totals.ranks.reduce((sum, tally, rank) =>
        sum + tally * (rank + 1), 0) / totals.matches).toFixed(2) : '—',
      moves: events.automatic + events.manual + events.computer,
      streak: readStreak(ledger, profile)
    };
  });
  readonly xpProgress = computed(() => {
    const xp = this.profile()?.xp ?? 0;
    const level = levelFor(xp);
    return { value: xp - 100 * (level - 1) ** 2, max: 100 * (2 * level - 1) };
  });

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef);
    afterNextRender(() => element.nativeElement.querySelector<HTMLElement>('h1')?.focus());
  }

  async saveName(event: SubmitEvent, field: HTMLInputElement, avatar: HTMLSelectElement, edit = false): Promise<void> {
    event.preventDefault();
    this.busy.set(true);
    const saved = edit
      ? await this.career.renameProfile(this.selected(), field.value, avatar.value as CareerAvatar)
      : await this.career.addProfile(field.value, avatar.value as CareerAvatar);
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
      : await this.career.resetStatistics(action);
    if (saved) {
      if (action === 'delete' || action === 'clear') this.selectProfile('');
      this.confirm.set(null);
    }
    this.busy.set(false);
  }

  selectProfile(id: string): void {
    this.selected.set(id);
    this.result.set('');
  }

  progressionTitle(level: number): string {
    return level >= 10 ? 'Arena Champion' : level >= 5 ? 'Tactician' : level >= 2 ? 'Contender' : 'Rookie';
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
