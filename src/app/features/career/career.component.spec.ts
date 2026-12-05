import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { LEGACY_RULESET, TRADITIONAL_RULESET } from '../../core/engine/board-routes';
import { GameEngine } from '../../core/engine/game-engine';
import type { Player } from '../../core/models/game.models';
import type { PersistedGameV2 } from '../../core/models/persistence.models';
import {
  buildRecord,
  createProfile,
  emptyLedger,
  recordCompletion
} from '../../core/career/career-ledger';
import type { CareerBackend } from '../../core/career/career-storage';
import { CAREER_BACKEND, CareerService } from '../../core/career/career.service';
import { CareerComponent } from './career.component';

function createSeededCareerBackend(): CareerBackend {
  const ledger = emptyLedger('personal');
  const p1 = 'profile-00000000-0000-4000-8000-000000000001';
  const p2 = 'profile-00000000-0000-4000-8000-000000000002';
  createProfile(ledger, p1, 'Aria', 100, 'red');
  createProfile(ledger, p2, 'Zane', 200, 'blue');

  const players: Player[] = [
    { id: 1, name: 'Aria', color: 'red', type: 'human', tokens: [56, 56, 56, 55], finished: 3, captured: 2 },
    { id: 2, name: 'Bot', color: 'green', type: 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
  ];
  const game = new GameEngine(3, true, TRADITIONAL_RULESET);
  game.start(players);
  game.players[0].tokens = [56, 56, 56, 55];
  game.players[0].finished = 3;
  game.players[0].captured = 2;
  game.evaluateRoll(1);
  const out = game.move(3, 1, 'automatic');
  game.resolveTurn(1, out.captures, out.finished);

  const classicWin: PersistedGameV2 = {
    version: 2,
    sessionId: 'sess-career-ui-01',
    revision: 3,
    metadata: { createdAt: 1_700_000_000_000, updatedAt: 1_700_000_060_000, completedAt: 1_700_000_060_000 },
    configuration: {
      players,
      ruleset: TRADITIONAL_RULESET,
      careerEdition: 'personal',
      careerHardAi: true,
      profileIds: [p1, null],
      gameMode: 'classic',
      advantagePreset: 'strong',
      difficulty: 'hard',
      maxConsecutiveSixes: 3,
      extraTurnOnCapture: true
    },
    engine: {
      players: game.players,
      currentPlayerIndex: 0,
      phase: 'GAME_OVER',
      dice: null,
      consecutiveSixes: 0,
      ranking: [1, 2],
      history: game.history,
      stats: game.stats,
      accounting: game.accounting
    },
    presentation: { diceDisplayByPlayer: [] }
  };

  const customLoss: PersistedGameV2 = {
    ...classicWin,
    sessionId: 'sess-career-ui-02',
    metadata: { createdAt: 1_700_100_000_000, updatedAt: 1_700_100_060_000, completedAt: 1_700_100_060_000 },
    configuration: {
      ...classicWin.configuration,
      ruleset: LEGACY_RULESET,
      gameMode: 'advantage',
      advantagePreset: 'custom',
      customProbabilities: { blueGreenSixPercent: 40, redYellowSixPercent: 10 },
      difficulty: 'medium',
      profileIds: [p1, null]
    },
    engine: {
      ...classicWin.engine,
      players: [
        { ...players[0], tokens: [10, -1, -1, -1], finished: 0, captured: 0 },
        { ...players[1], tokens: [56, 56, 56, 56], finished: 4, captured: 1 }
      ],
      ranking: [2, 1]
    }
  };

  recordCompletion(ledger, buildRecord(classicWin, 'personal'));
  recordCompletion(ledger, buildRecord(customLoss, 'personal'));

  let raw: string | null = JSON.stringify(ledger);
  return {
    async transact<T>(op: (current: string | null) => { result: T; write?: string }): Promise<T> {
      const res = op(raw);
      if (res.write !== undefined) raw = res.write;
      return res.result;
    }
  };
}

describe('CareerComponent — Profiles, Analytics, Match History Filters & Privacy Controls', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('creates, inspects, and renames profiles, renders analytics/achievements, filters match history, and executes privacy actions', async () => {
    await TestBed.configureTestingModule({
      imports: [CareerComponent],
      providers: [{ provide: CAREER_BACKEND, useValue: createSeededCareerBackend() }]
    }).compileComponents();

    const service = TestBed.inject(CareerService);
    await service.refresh();

    const fixture = TestBed.createComponent(CareerComponent);
    const comp = fixture.componentInstance;
    let closed = 0;
    comp.close.subscribe(() => {
      closed++;
    });
    fixture.detectChanges();

    // Verify progression titles across level tiers
    expect(comp.progressionTitle(1)).toBe('Rookie');
    expect(comp.progressionTitle(2)).toBe('Contender');
    expect(comp.progressionTitle(5)).toBe('Tactician');
    expect(comp.progressionTitle(10)).toBe('Arena Champion');
    expect(comp.label('local')).toBe('Pass and play');
    expect(comp.label('hard')).toBe('Hard');

    const root = fixture.nativeElement as HTMLElement;

    // Select Aria profile and inspect overview totals, achievements, and breakdown analytics
    const profileSelect = root.querySelector<HTMLSelectElement>('label.filter select')!;
    profileSelect.value = 'profile-00000000-0000-4000-8000-000000000001';
    profileSelect.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(comp.profile()?.name).toBe('Aria');
    expect(comp.summary()).toMatchObject({ nonWins: 1, rate: '50.0%' });
    expect(comp.breakdown().length).toBe(2);
    expect(root.textContent).toContain('Mode and ruleset analytics');
    expect(root.textContent).toContain('Fastest win');

    // Rename selected profile via actual DOM form submission
    const forms = root.querySelectorAll('form');
    expect(forms.length).toBe(2);
    const editInput = forms[1].querySelector<HTMLInputElement>('input')!;
    const editAvatar = forms[1].querySelector<HTMLSelectElement>('select')!;
    editInput.value = 'Commander Aria';
    editAvatar.value = 'yellow';
    forms[1].dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true }));
    await new Promise(resolve => setTimeout(resolve, 15));
    fixture.detectChanges();
    expect(comp.profile()?.name).toBe('Commander Aria');

    // Create a brand-new profile via actual DOM Create profile form submission
    const newInput = forms[0].querySelector<HTMLInputElement>('input')!;
    const newAvatar = forms[0].querySelector<HTMLSelectElement>('select')!;
    newInput.value = 'Rookie Kai';
    newAvatar.value = 'green';
    forms[0].dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true }));
    await new Promise(resolve => setTimeout(resolve, 15));
    fixture.detectChanges();
    expect(comp.profile()?.name).toBe('Rookie Kai');
    expect(root.textContent).toContain('Complete a match to begin earning achievements.');
    expect(root.textContent).toContain('Choose this profile at match setup to build its statistics.');

    // Switch back to Aria and exercise Match History tab + all filters + match details modal
    comp.selectProfile('profile-00000000-0000-4000-8000-000000000001');
    const tabButtons = root.querySelectorAll<HTMLButtonElement>('.career-tabs button');
    tabButtons[1].click();
    fixture.detectChanges();

    expect(comp.history()).toHaveLength(2);

    const filterSelects = root.querySelectorAll<HTMLSelectElement>('.filters select');
    // Mode filter: 'advantage'
    filterSelects[0].value = 'advantage';
    filterSelects[0].dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(comp.history()).toHaveLength(1);

    // Open Match Details dialog on the custom advantage match & close with Escape + inspect classic match too
    const matchBtns = root.querySelectorAll<HTMLButtonElement>('.match-list button');
    matchBtns[0].click();
    fixture.detectChanges();
    expect(root.querySelector('#match-detail-title')?.textContent).toBe('Match details');
    expect(root.textContent).toContain('Six chance 40% for Blue and Green');
    expect(root.textContent).toContain('Legacy rules');
    root.querySelector('#match-detail-title')!.closest('section')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    fixture.detectChanges();
    expect(comp.selectedMatch()).toBeNull();

    // Also inspect the classic Traditional match details (rolls !== null, traditional rules, classic mode)
    filterSelects[0].value = 'classic';
    filterSelects[0].dispatchEvent(new Event('change'));
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('.match-list button')!.click();
    fixture.detectChanges();
    expect(root.textContent).toContain('Traditional rules');
    root.querySelector<HTMLButtonElement>('[data-dialog-autofocus]')!.click();
    fixture.detectChanges();

    // Exercise remaining filters: mode='', players='2', result='win', opponents='hard', rules='traditional-v2', dates
    filterSelects[0].value = '';
    filterSelects[0].dispatchEvent(new Event('change'));
    filterSelects[1].value = '2';
    filterSelects[1].dispatchEvent(new Event('change'));
    filterSelects[2].value = 'win';
    filterSelects[2].dispatchEvent(new Event('change'));
    filterSelects[3].value = 'hard';
    filterSelects[3].dispatchEvent(new Event('change'));
    filterSelects[4].value = 'traditional-v2';
    filterSelects[4].dispatchEvent(new Event('change'));

    const dateInputs = root.querySelectorAll<HTMLInputElement>('.filters input[type="date"]');
    dateInputs[0].value = '2023-01-01';
    dateInputs[0].dispatchEvent(new Event('change'));
    dateInputs[1].value = '2025-01-01';
    dateInputs[1].dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(comp.history()).toHaveLength(1);

    // Date filter with no matches triggers @empty branch
    dateInputs[0].value = '2030-01-01';
    dateInputs[0].dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(comp.history()).toHaveLength(0);
    expect(root.textContent).toContain('No matches in this view.');

    // Return to overview tab and exercise privacy confirmation DOM buttons (Cancel, Escape, and Confirm)
    comp.selectProfile('profile-00000000-0000-4000-8000-000000000001');
    tabButtons[0].click();
    fixture.detectChanges();

    // Surface error banner & Retry click
    service.error.set('Temporary ledger warning');
    fixture.detectChanges();
    const retryAlertBtn = root.querySelector<HTMLButtonElement>('p[role="alert"] button')!;
    retryAlertBtn.click();
    await new Promise(resolve => setTimeout(resolve, 15));
    fixture.detectChanges();

    // Click 'Delete profile' button, then Cancel inside privacy dialog
    Array.from(root.querySelectorAll<HTMLButtonElement>('button.danger'))
      .find(btn => btn.textContent?.includes('Delete profile'))!
      .click();
    fixture.detectChanges();
    expect(root.querySelector('#privacy-title')?.textContent).toContain('Delete profile?');
    root.querySelector<HTMLButtonElement>('.career-modal button[data-dialog-autofocus]')!.click();
    fixture.detectChanges();
    expect(comp.confirm()).toBeNull();

    // Click each management button in DOM and confirm via modal danger button
    for (const label of [
      'Reset progression',
      'Clear match history',
      'Delete profile',
      'Reset statistics',
      'Clear Career data'
    ]) {
      const trigger = Array.from(root.querySelectorAll<HTMLButtonElement>('button.danger')).find(
        btn => btn.textContent?.trim() === label
      );
      expect(trigger).toBeDefined();
      trigger!.click();
      fixture.detectChanges();
      const modalConfirm = root.querySelector<HTMLButtonElement>('.career-modal button.danger')!;
      modalConfirm.click();
      await new Promise(resolve => setTimeout(resolve, 15));
      fixture.detectChanges();
      expect(comp.confirm()).toBeNull();
    }
    expect(comp.profiles()).toEqual([]);

    // Emit close back to Home
    root.querySelector<HTMLButtonElement>('.career-header button')!.click();
    expect(closed).toBe(1);
  });
});
