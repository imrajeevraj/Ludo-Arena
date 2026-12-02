import { TestBed } from '@angular/core/testing';
import type { Player } from '../../core/models/game.models';
import { emptySeatMetrics } from '../../core/models/session.models';
import { WinnerCelebrationComponent } from './winner-celebration.component';

describe('WinnerCelebrationComponent', () => {
  it('shows committed moves for each player in finishing order', () => {
    const fixture = TestBed.createComponent(WinnerCelebrationComponent);
    const players: Player[] = [
      { id: 1, name: 'Human', color: 'red', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
      { id: 2, name: 'Computer', color: 'green', type: 'computer', tokens: [56, 56, 56, 56], finished: 4, captured: 0 }
    ];
    fixture.componentRef.setInput('players', players);
    fixture.componentRef.setInput('ranking', [2, 1]);
    fixture.componentRef.setInput('accounting', [
      { ...emptySeatMetrics(), manual: 12, automatic: 9 },
      { ...emptySeatMetrics(), computer: 37 }
    ]);
    fixture.detectChanges();

    const standings = fixture.nativeElement.querySelectorAll('.ranking-list .rank-metrics');
    expect(standings[0].textContent).toContain('37 Moves');
    expect(standings[1].textContent).toContain('21 Moves');
  });
});
