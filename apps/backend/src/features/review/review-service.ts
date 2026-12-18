import { ForbiddenError, NotFoundError } from '../../utils/errors.js';
import { BookId } from '../book/book.js';
import type { IBookRepository } from '../book/book-repository.js';
import type { IFriendRepository } from '../social/friend/friend-repository.js';
import type { IReadingStatusRepository } from '../reading/status/reading-status-repository.js';
import { CanSeeProfilePart } from '../user/profile-visibility.js';
import { UserId } from '../user/user.js';
import type { IUserRepository } from '../user/user-repository.js';
import { Rating, Review, ReviewComment, ReviewNotAllowedError } from './review.js';
import type { IReviewRepository } from './review-repository.js';
import type { BookReviewsView, ProfileReviewView, ReviewQuery } from './review-query.js';

export interface WriteReviewCommand {
  userId: unknown;
  bookId: unknown;
  rating: unknown;
  comment?: unknown;
}

// Application service: one method per review use case (F-LIB-02).
export class ReviewService {
  constructor(
    private readonly reviews: IReviewRepository,
    private readonly readingStatuses: IReadingStatusRepository,
    private readonly books: IBookRepository,
    private readonly users: IUserRepository,
    private readonly friends: IFriendRepository,
    private readonly query: ReviewQuery,
  ) {}

  /** Creates or replaces the reader's review; only books they have started can be reviewed. */
  async write(command: WriteReviewCommand): Promise<Review> {
    const userId = UserId.of(command.userId);
    const bookId = BookId.of(command.bookId);
    const rating = Rating.of(command.rating);
    const comment = ReviewComment.of(command.comment);

    if (!(await this.books.findVisibleTo(bookId, userId))) throw new NotFoundError('Book');
    const status = await this.readingStatuses.findByUserAndBook(userId, bookId);
    if (!status?.allowsReview) throw new ReviewNotAllowedError();

    const existing = await this.reviews.findByUserAndBook(userId, bookId);
    const review = existing ?? Review.write(userId, bookId, rating, comment);
    if (existing) existing.revise(rating, comment);

    await this.reviews.save(review);
    return review;
  }

  /** Deletes the reader's review; deleting one that does not exist is not an error. */
  async remove(userId: unknown, bookId: unknown): Promise<void> {
    await this.reviews.delete(UserId.of(userId), BookId.of(bookId));
  }

  async forBook(bookId: unknown, viewerId: unknown): Promise<BookReviewsView> {
    const id = BookId.of(bookId);
    const viewer = UserId.of(viewerId);
    // #178: the reviews of another reader's private book are not found either.
    if (!(await this.books.findVisibleTo(id, viewer))) throw new NotFoundError('Book');
    return this.query.forBook(id, viewer);
  }

  /** A profile's reviews follow the owner's `reviews` setting (#287). */
  async forProfile(profileUserId: unknown, viewerId: unknown): Promise<ProfileReviewView[]> {
    const ownerId = UserId.of(profileUserId);
    const viewer = UserId.of(viewerId);
    const owner = await this.users.findById(ownerId);
    if (!owner) throw new NotFoundError('User');

    const access = new CanSeeProfilePart(owner.id, owner.visibility);
    const isFriend = access.needsFriendship(viewer, 'reviews')
      ? await this.friends.areFriends(ownerId, viewer)
      : false;
    if (!access.isSatisfiedBy(viewer, isFriend, 'reviews')) {
      throw new ForbiddenError("This reader's reviews are private");
    }

    // #178: reviews of reader-added books are shown on the profile to its owner only.
    return this.query.forUser(ownerId, { withPrivateBooks: ownerId.equals(viewer) });
  }
}
