/**
 * Value object (F-EXP-06): a sparse vector of weighted book features, keyed `g:<genre>`,
 * `t:<subjectId>` or `a:<authorId>`. Immutable: every operation returns a new vector.
 */
export class FeatureVector {
  private constructor(private readonly weights: ReadonlyMap<string, number>) {}

  static empty(): FeatureVector {
    return new FeatureVector(new Map());
  }

  /** Repeated keys are summed; zero weights are dropped. */
  static of(entries: Iterable<readonly [string, number]>): FeatureVector {
    const weights = new Map<string, number>();
    for (const [key, weight] of entries) weights.set(key, (weights.get(key) ?? 0) + weight);
    for (const [key, weight] of weights) if (weight === 0) weights.delete(key);
    return new FeatureVector(weights);
  }

  get(key: string): number {
    return this.weights.get(key) ?? 0;
  }

  entries(): IterableIterator<[string, number]> {
    return this.weights.entries();
  }

  add(other: FeatureVector): FeatureVector {
    return FeatureVector.of([...this.weights, ...other.weights]);
  }

  scale(factor: number): FeatureVector {
    return FeatureVector.of([...this.weights].map(([key, w]) => [key, w * factor] as const));
  }

  dot(other: FeatureVector): number {
    // Walk the smaller vector.
    const [small, large] = this.weights.size <= other.weights.size ? [this, other] : [other, this];
    let sum = 0;
    for (const [key, weight] of small.weights) sum += weight * large.get(key);
    return sum;
  }

  norm(): number {
    return Math.sqrt(this.dot(this));
  }

  /** In [0, 1] for non-negative weights; 0 when either vector is empty. */
  cosine(other: FeatureVector): number {
    const denominator = this.norm() * other.norm();
    return denominator === 0 ? 0 : this.dot(other) / denominator;
  }
}
