/**
 * Multi-Paxos Ballot Proposer & Promise/Accept State Machine [DIST-ENGINE-07]
 * Enforces safety invariants: an acceptor never promises a lower ballot
 * and always returns the highest-numbered previously accepted proposal.
 */

export interface PromiseResponse<T = unknown> {
  promised: boolean;
  highestPromisedBallot: number;
  acceptedBallot: number | null;
  acceptedValue: T | null;
}

export class PaxosBallotAcceptorService<T = unknown> {
  private promisedBallot = 0;
  private acceptedBallot: number | null = null;
  private acceptedValue: T | null = null;

  public prepare(ballot: number): PromiseResponse<T> {
    if (ballot <= this.promisedBallot) {
      return {
        promised: false,
        highestPromisedBallot: this.promisedBallot,
        acceptedBallot: this.acceptedBallot,
        acceptedValue: this.acceptedValue,
      };
    }
    this.promisedBallot = ballot;
    return {
      promised: true,
      highestPromisedBallot: this.promisedBallot,
      acceptedBallot: this.acceptedBallot,
      acceptedValue: this.acceptedValue,
    };
  }

  public accept(ballot: number, value: T): boolean {
    if (ballot < this.promisedBallot) {
      return false;
    }
    this.promisedBallot = ballot;
    this.acceptedBallot = ballot;
    this.acceptedValue = value;
    return true;
  }
}
